import type { Chart, Range } from "../shared/api.ts";

const Intervals: Record<Range, string> = {
  "5y": "1wk",
  "1y": "1d",
  "3mo": "1d",
  "1mo": "1d",
  "7d": "30m",
  "1d": "5m",
};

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
          timestamp?: number[];
          indicators: { quote: { close?: (number | null)[] }[] };
        }[]
      | null;
  };
};

/** Yahoo Finance から株価を取得する。銘柄がなければ null を返す */
export const fetchYahooChart = async (
  symbol: string,
  range: Range,
): Promise<{ name: string; currency: string | null; chart: Chart } | null> => {
  const url = new URL(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`,
  );
  url.searchParams.set("range", range);
  url.searchParams.set("interval", Intervals[range]);

  const response = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Yahoo Finance が ${response.status} を返しました`);

  const result = (await response.json<YahooResponse>()).chart.result?.[0];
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
