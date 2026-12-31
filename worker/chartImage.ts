import { priceScale } from "../shared/priceScale.ts";

// Discord は SVG を表示できないため、折れ線だけの PNG を自前で作る。
// 色はパレットの番号で持つ。背景と塗りのそれぞれに、線の色へ近づく段階を用意して縁をなめらかにする
// 無料プランの CPU 時間(10ms)に収めるため、Discord で表示される幅に近い大きさにとどめる
const Width = 480;
const Height = 160;
const Padding = 8;
const LineRadius = 1.25;
const Shades = 16;
const AreaOffset = Shades;
const CostIndex = Shades * 2;

type Rgb = [number, number, number];
const Background: Rgb = [25, 25, 25];
const Line: Rgb = [51, 140, 237];
const Cost: Rgb = [156, 156, 156];

const mix = (from: Rgb, to: Rgb, ratio: number) =>
  from.map((value, i) => Math.round(value + (to[i] - value) * ratio)) as Rgb;
const shades = (from: Rgb) =>
  Array.from({ length: Shades }, (_, i) => mix(from, Line, i / (Shades - 1)));
const Palette = new Uint8Array(
  [...shades(Background), ...shades(mix(Background, Line, 0.15)), Cost].flat(),
);

const CrcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

const crc32 = (bytes: Uint8Array) => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CrcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

/** PNG のチャンク: 長さ・種類・中身・CRC */
const pngChunk = (type: string, data: Uint8Array) => {
  const bytes = new Uint8Array(data.length + 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  bytes.set(new TextEncoder().encode(type), 4);
  bytes.set(data, 8);
  view.setUint32(data.length + 8, crc32(bytes.subarray(4, data.length + 8)));
  return bytes;
};

const encodePng = async (rows: Uint8Array<ArrayBuffer>) => {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, Width);
  view.setUint32(4, Height);
  // 8 ビットのパレット形式
  header.set([8, 3], 8);

  const deflate = new CompressionStream("deflate");
  const writer = deflate.writable.getWriter();
  const [compressed] = await Promise.all([
    new Response(deflate.readable).arrayBuffer(),
    writer.write(rows),
    writer.close(),
  ]);
  return new Blob(
    [
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      pngChunk("IHDR", header),
      pngChunk("PLTE", Palette),
      pngChunk("IDAT", new Uint8Array(compressed)),
      pngChunk("IEND", new Uint8Array()),
    ],
    { type: "image/png" },
  );
};

/** 株価の折れ線と、取得単価の破線を描いた PNG を作る。prices は 2 件以上 */
export const renderChart = (prices: number[], averageCost: number | null) => {
  const { min, max, costFits } = priceScale(prices, averageCost);
  const y = (price: number) => Padding + ((max - price) / (max - min)) * (Height - Padding * 2);
  const step = (Width - Padding * 2) / (prices.length - 1);
  const points = prices.map((price, i) => ({ x: Padding + i * step, y: y(price) }));

  // 各行の先頭に、フィルターの種類(0 = なし)を表す 1 バイトが入る
  const stride = Width + 1;
  const rows = new Uint8Array(stride * Height);

  for (let x = Padding; x < Width - Padding; x++) {
    const i = Math.min(Math.floor((x - Padding) / step), points.length - 2);
    const ratio = (x - points[i].x) / step;
    const top = Math.round(points[i].y + (points[i + 1].y - points[i].y) * ratio);
    for (let row = top; row < Height; row++) rows[row * stride + x + 1] = AreaOffset;
  }

  if (averageCost !== null && costFits) {
    const row = Math.round(y(averageCost));
    for (let x = Padding; x < Width - Padding; x++) {
      if ((x - Padding) % 10 >= 6) continue;
      rows[row * stride + x + 1] = CostIndex;
    }
  }

  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i], points[i + 1]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const lengthSquared = dx * dx + dy * dy;
    const margin = LineRadius + 1;
    for (
      let row = Math.floor(Math.min(a.y, b.y) - margin);
      row <= Math.max(a.y, b.y) + margin;
      row++
    ) {
      for (let x = Math.floor(a.x - margin); x <= b.x + margin; x++) {
        const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (row - a.y) * dy) / lengthSquared));
        const distance = Math.sqrt((x - a.x - t * dx) ** 2 + (row - a.y - t * dy) ** 2);
        const shade = Math.round(Math.min(1, LineRadius + 0.5 - distance) * (Shades - 1));
        if (shade <= 0) continue;
        const position = row * stride + x + 1;
        const current = rows[position] === CostIndex ? 0 : rows[position];
        const base = current >= AreaOffset ? AreaOffset : 0;
        rows[position] = Math.max(current, base + shade);
      }
    }
  }

  return encodePng(rows);
};
