import type { Chart, PricePoint, Range } from "../shared/api.ts";

const Intervals: Record<Range, string> = {
  "5y": "1wk",
  "1y": "1d",
  "3mo": "1d",
  "1mo": "1d",
  "7d": "30m",
  "1d": "5m",
};

/** ratio は 1 株が何株になったか。date は YYYY-MM-DD */
export type Split = { date: string; ratio: number };

type YahooResponse = {
  chart: {
    result:
      | {
          meta: {
            symbol: string;
            currency: string | null;
            regularMarketPrice: number;
            chartPreviousClose?: number;
            longName?: string;
            shortName?: string;
          };
          events?: {
            splits?: Record<string, { date: number; numerator: number; denominator: number }>;
          };
          timestamp?: number[];
          indicators: { quote: { close?: (number | null)[]; high?: (number | null)[] }[] };
        }[]
      | null;
  };
};

const request = async (url: URL) => {
  const response = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Yahoo Finance が ${response.status} を返しました`);
  return response;
};

const requestChart = async (symbol: string, params: Record<string, string>) => {
  const url = new URL(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`,
  );
  url.search = new URLSearchParams(params).toString();

  const response = await request(url);
  return (await response?.json<YahooResponse>())?.chart.result?.[0] ?? null;
};

// 1 回のリクエストで指定できる銘柄の数
const MaxSymbols = 20;

type SparkResponse = Record<string, { timestamp?: number[]; close?: (number | null)[] } | null>;

/** 直近 6 ヶ月の日ごとの終値をまとめて取得する。取引時間中は、最後の値が今の株価になる */
export const fetchDailyCloses = async (symbols: string[]) => {
  const chunks = Array.from({ length: Math.ceil(symbols.length / MaxSymbols) }, (_, i) =>
    symbols.slice(i * MaxSymbols, (i + 1) * MaxSymbols),
  );
  const closes = new Map<string, PricePoint[]>();
  await Promise.all(
    chunks.map(async (chunk) => {
      const url = new URL("https://query1.finance.yahoo.com/v8/finance/spark");
      url.search = new URLSearchParams({
        symbols: chunk.join(","),
        range: "6mo",
        interval: "1d",
      }).toString();
      const response = await request(url);
      const found = (await response?.json<SparkResponse>()) ?? {};
      for (const [symbol, item] of Object.entries(found)) {
        const points = (item?.timestamp ?? []).flatMap((time, i) => {
          const price = item?.close?.[i];
          return price == null ? [] : [{ time, price }];
        });
        closes.set(symbol, points);
      }
    }),
  );
  return closes;
};

/** 直近 2 年の株式分割を取得する */
export const fetchSplits = async (symbol: string): Promise<Split[]> => {
  const result = await requestChart(symbol, { range: "2y", interval: "3mo", events: "split" });
  return Object.values(result?.events?.splits ?? {}).map((split) => ({
    date: new Date(split.date * 1000).toISOString().slice(0, 10),
    ratio: split.numerator / split.denominator,
  }));
};

/** 全期間の最高値(取引時間中の高値、株式分割を反映済み)を取得する */
export const fetchAllTimeHigh = async (symbol: string) => {
  const result = await requestChart(symbol, { range: "max", interval: "1mo" });
  const highs = result?.indicators.quote[0]?.high?.filter((high) => high !== null) ?? [];
  return highs.length > 0 ? Math.max(...highs) : null;
};

/** 1 米ドルあたりの円を取得する */
export const fetchUsdJpy = async () => {
  const result = await requestChart("JPY=X", { range: "1d", interval: "1h" });
  const rate = result?.meta.regularMarketPrice;
  if (!rate) throw new Error("為替レートを取得できませんでした");
  return rate;
};

/** Yahoo Finance から株価を取得する。銘柄がなければ null を返す */
export const fetchYahooChart = async (
  symbol: string,
  range: Range,
): Promise<{ name: string; currency: string | null; chart: Chart } | null> => {
  const result = await requestChart(symbol, { range, interval: Intervals[range] });
  if (!result) return null;

  const { meta, timestamp = [], indicators } = result;
  const closes = indicators.quote[0]?.close ?? [];
  // 取引がなかった時間帯は null になるため除く
  const points = timestamp.flatMap((time, i) => {
    const price = closes[i];
    return price == null ? [] : [{ time, price }];
  });

  const firstPrice = points[0]?.price ?? meta.regularMarketPrice;

  return {
    name: meta.longName ?? meta.shortName ?? symbol,
    currency: meta.currency,
    chart: {
      symbol,
      range,
      price: meta.regularMarketPrice,
      basePrice: range === "1d" ? (meta.chartPreviousClose ?? firstPrice) : firstPrice,
      fetchedAt: Math.floor(Date.now() / 1000),
      points,
    },
  };
};
