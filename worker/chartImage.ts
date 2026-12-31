import { priceScale } from "../shared/priceScale.ts";

// Discord は SVG を表示できないため、折れ線だけの PNG を自前で作る。
// 色はパレットの番号で持つ。背景と塗りのそれぞれに、線の色へ近づく段階を用意して縁をなめらかにする
// 無料プランの CPU 時間(10ms)に収めるため、Discord で表示される幅に近い大きさにとどめる
const Width = 480;
const Height = 160;
const Padding = 8;
const LineRadius = 1.25;
// 最高値の文字を置くための余白
const PaddingTop = 26;
const Shades = 16;
const AreaOffset = Shades;
const CostIndex = Shades * 2;
const TextIndex = CostIndex + 1;

type Rgb = [number, number, number];
const Background: Rgb = [25, 25, 25];
const Line: Rgb = [51, 140, 237];
const Cost: Rgb = [156, 156, 156];
const Text: Rgb = [239, 239, 239];

const mix = (from: Rgb, to: Rgb, ratio: number) =>
  from.map((value, i) => Math.round(value + (to[i] - value) * ratio)) as Rgb;
const shades = (from: Rgb) =>
  Array.from({ length: Shades }, (_, i) => mix(from, Line, i / (Shades - 1)));
const Palette = new Uint8Array(
  [...shades(Background), ...shades(mix(Background, Line, 0.15)), Cost, Text].flat(),
);

// 最高値を書くための 5×7 の文字。1 行を 5 ビットで表す
const Glyphs: Record<string, number[]> = {
  "0": [14, 17, 19, 21, 25, 17, 14],
  "1": [4, 12, 4, 4, 4, 4, 14],
  "2": [14, 17, 1, 2, 4, 8, 31],
  "3": [31, 2, 4, 2, 1, 17, 14],
  "4": [2, 6, 10, 18, 31, 2, 2],
  "5": [31, 16, 30, 1, 1, 17, 14],
  "6": [6, 8, 16, 30, 17, 17, 14],
  "7": [31, 1, 2, 4, 8, 8, 8],
  "8": [14, 17, 17, 14, 17, 17, 14],
  "9": [14, 17, 17, 15, 1, 2, 12],
  $: [4, 15, 20, 14, 5, 30, 4],
  ".": [0, 0, 0, 0, 0, 12, 12],
  H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14],
  G: [14, 17, 16, 23, 17, 17, 15],
  "↑": [4, 14, 21, 4, 4, 4, 4],
  " ": [0, 0, 0, 0, 0, 0, 0],
};
const GlyphScale = 2;
const GlyphAdvance = 6 * GlyphScale;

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

const drawDashedLine = (rows: Uint8Array, stride: number, row: number, color: number) => {
  for (let x = Padding; x < Width - Padding; x++) {
    if ((x - Padding) % 10 < 6) rows[row * stride + x + 1] = color;
  }
};

/** 右端に寄せて文字を書く。top は文字の上端 */
const drawText = (rows: Uint8Array, stride: number, text: string, top: number) => {
  const textWidth = text.length * GlyphAdvance;
  const left = Width - Padding - textWidth;
  // 取得単価の破線と重なっても読めるように、背景を塗る
  for (let row = top - 1; row <= top + 7 * GlyphScale; row++) {
    rows.fill(0, row * stride + left - 1, row * stride + left + textWidth + 1);
  }
  for (const [i, character] of text.split("").entries()) {
    for (const [glyphRow, bits] of Glyphs[character].entries()) {
      for (let column = 0; column < 5; column++) {
        if (!(bits & (16 >> column))) continue;
        for (let dy = 0; dy < GlyphScale; dy++) {
          const start =
            (top + glyphRow * GlyphScale + dy) * stride +
            left +
            i * GlyphAdvance +
            column * GlyphScale +
            1;
          rows.fill(TextIndex, start, start + GlyphScale);
        }
      }
    }
  }
};

/** 株価の折れ線と、取得単価・全期間の最高値の破線を描いた PNG を作る。prices は 2 件以上 */
export const renderChart = (
  prices: number[],
  averageCost: number | null,
  allTimeHigh: number | null,
) => {
  const { min, max } = priceScale(
    prices,
    [averageCost, allTimeHigh].filter((price) => price !== null),
  );
  const isVisible = (price: number) => price >= min && price <= max;
  const y = (price: number) =>
    PaddingTop + ((max - price) / (max - min)) * (Height - PaddingTop - Padding);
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

  if (averageCost !== null && isVisible(averageCost)) {
    drawDashedLine(rows, stride, Math.round(y(averageCost)), CostIndex);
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

  if (allTimeHigh !== null) {
    const visible = isVisible(allTimeHigh);
    const row = visible ? Math.round(y(allTimeHigh)) : PaddingTop;
    if (visible) drawDashedLine(rows, stride, row, TextIndex);
    const label = `HIGH $${allTimeHigh.toFixed(2)}${visible ? "" : " ↑"}`;
    drawText(rows, stride, label, row - 5 - 7 * GlyphScale);
  }
  return encodePng(rows);
};
