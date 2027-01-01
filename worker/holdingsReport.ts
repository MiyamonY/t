import type { Chart, Range, Ticker } from "../shared/api.ts";
import { loadAllTimeHigh } from "./allTimeHigh.ts";
import { renderChart } from "./chartImage.ts";
import { loadChart } from "./charts.ts";
import { loadUsdJpy } from "./exchangeRate.ts";

// 通知音を鳴らさずに送る、Discord のメッセージのフラグ
const SuppressNotifications = 1 << 12;
const Colors = { up: 0x0aac23, down: 0xdc3c3d };

/** today は 1 日のチャート */
type Quote = { ticker: Ticker; today: Chart };

type Embed = {
  title: string;
  description: string;
  color: number;
  image?: { url: string };
  footer?: { text: string };
};

const number = (digits: number) =>
  new Intl.NumberFormat("ja-JP", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const usd = number(2);
const jpy = number(0);
const dateFormat = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  dateStyle: "medium",
});
const sign = (value: number) => (value > 0 ? "+" : value < 0 ? "-" : "");
const mark = (value: number) => (value > 0 ? "▲" : value < 0 ? "▼" : "±");
const signedUsd = (value: number) => `${sign(value)}$${usd.format(Math.abs(value))}`;
const signedJpy = (value: number) => `${sign(value)}${jpy.format(Math.abs(value))}円`;
const percent = (diff: number, base: number) =>
  base > 0 ? ` (${sign(diff)}${usd.format(Math.abs((diff / base) * 100))}%)` : "";

const change = (diff: number, base: number, usdJpy: number) =>
  `${mark(diff)} ${signedUsd(diff)}${percent(diff, base)} / ${signedJpy(diff * usdJpy)}`;

const colorOf = (diff: number) => (diff >= 0 ? Colors.up : Colors.down);
const shares = ({ ticker }: Quote) => ticker.holding?.shares ?? 0;

const summarize = (quotes: Quote[], failed: string[], usdJpy: number): Embed => {
  const total = { value: 0, cost: 0, previous: 0 };
  for (const quote of quotes) {
    total.value += shares(quote) * quote.today.price;
    total.cost += shares(quote) * (quote.ticker.holding?.averageCost ?? 0);
    total.previous += shares(quote) * quote.today.basePrice;
  }

  const lines = [];
  if (total.value > 0) {
    lines.push(
      `**評価損益 ${change(total.value - total.cost, total.cost, usdJpy)}**`,
      `前日比 ${change(total.value - total.previous, total.previous, usdJpy)}`,
      `評価額 $${usd.format(total.value)} / ${jpy.format(total.value * usdJpy)}円`,
    );
  }
  if (failed.length > 0) lines.push(`取得できませんでした(合計に含みません): ${failed.join(", ")}`);
  return {
    title: `保有株 ${dateFormat.format(new Date())}`,
    description: lines.join("\n"),
    color: colorOf(total.value - total.cost),
    footer: {
      text: `1ドル = ${usd.format(usdJpy)}円で換算 ・ 銘柄ごとのグラフは3ヶ月、破線は取得単価(灰)と全期間の最高値(白)`,
    },
  };
};

/** quarter は 3 ヶ月のチャート。quarter と全期間の最高値は、取得できなければ null */
const describeQuote = async (
  { ticker, today }: Quote,
  quarter: Chart | null,
  allTimeHigh: number | null,
  usdJpy: number,
) => {
  const { holding, symbol } = ticker;
  const lines = [];
  const profit = holding ? holding.shares * (today.price - holding.averageCost) : null;
  if (holding && profit !== null) {
    lines.push(`**評価損益 ${change(profit, holding.shares * holding.averageCost, usdJpy)}**`);
  }
  const daily = today.price - today.basePrice;
  lines.push(`前日比 ${mark(daily)} ${signedUsd(daily)}${percent(daily, today.basePrice)}`);

  const embed: Embed = {
    title: `${symbol} $${usd.format(today.price)}`,
    description: "",
    color: colorOf(profit ?? daily),
  };
  let image: Blob | null = null;
  if (quarter && quarter.points.length > 1) {
    const diff = today.price - quarter.basePrice;
    lines.push(`3ヶ月 ${mark(diff)} ${signedUsd(diff)}${percent(diff, quarter.basePrice)}`);
    image = await renderChart(
      quarter.points.map((point) => point.price),
      holding?.averageCost ?? null,
      allTimeHigh,
    );
    embed.image = { url: `attachment://${symbol}.png` };
  } else {
    lines.push("3ヶ月のグラフを取得できませんでした");
  }
  if (allTimeHigh !== null) {
    lines.push(
      `最高値 $${usd.format(allTimeHigh)}・今の株価との差${percent(today.price - allTimeHigh, allTimeHigh)}`,
    );
  }
  embed.description = lines.join("\n");
  return { embed, file: image && { name: `${symbol}.png`, image } };
};

const post = async (
  webhookUrl: string,
  { embed, file }: { embed: Embed; file: { name: string; image: Blob } | null },
  flags = 0,
) => {
  const form = new FormData();
  form.set(
    "payload_json",
    JSON.stringify({ embeds: [embed], allowed_mentions: { parse: [] }, flags }),
  );
  if (file) form.set("files[0]", file.image, file.name);
  const response = await fetch(webhookUrl, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(20_000),
  });
  // URL は秘密の値なので、エラーに含めない
  if (!response.ok) throw new Error(`Discord が ${response.status} を返しました`);
};

const requireWebhookUrl = (webhookUrl: string | undefined) => {
  if (!webhookUrl) throw new Error("DISCORD_WEBHOOK_URL が設定されていません");
  return webhookUrl;
};

const loadOrNull = (db: D1Database, symbol: string, range: Range) =>
  loadChart(db, symbol, range).catch((error: unknown) => {
    console.error(symbol, error);
    return null;
  });

/** 保有株の合計の損益を Discord に送る */
export const sendTotalReport = async (
  db: D1Database,
  tickers: Ticker[],
  webhookUrl: string | undefined,
) => {
  const url = requireWebhookUrl(webhookUrl);
  const held = tickers.filter((ticker) => ticker.held);
  if (held.length === 0) return;

  const usdJpy = await loadUsdJpy(db);
  const quotes: Quote[] = [];
  const failed: string[] = [];
  await Promise.all(
    held.map(async (ticker) => {
      const today = await loadOrNull(db, ticker.symbol, "1d");
      if (today) quotes.push({ ticker, today });
      else failed.push(ticker.symbol);
    }),
  );
  await post(url, { embed: summarize(quotes, failed, usdJpy), file: null });
};

/** 1 銘柄の損益と 3 ヶ月のグラフを Discord に送る */
export const sendHoldingReport = async (
  db: D1Database,
  ticker: Ticker,
  webhookUrl: string | undefined,
) => {
  const url = requireWebhookUrl(webhookUrl);
  const { symbol } = ticker;
  const [usdJpy, today, quarter, savedHigh] = await Promise.all([
    loadUsdJpy(db),
    loadChart(db, symbol, "1d"),
    loadOrNull(db, symbol, "3mo"),
    loadAllTimeHigh(db, symbol),
  ]);
  if (!today) throw new Error(`${symbol} の株価が見つかりませんでした`);
  // 保存した後に更新された最高値は、今の株価から補う
  const allTimeHigh = savedHigh === null ? null : Math.max(savedHigh, today.price);
  // 銘柄の数だけ通知音が鳴らないようにする。合計の通知では鳴る
  await post(
    url,
    await describeQuote({ ticker, today }, quarter, allTimeHigh, usdJpy),
    SuppressNotifications,
  );
};
