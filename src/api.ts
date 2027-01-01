import type {
  ApiError,
  ChartWithHigh,
  Eps,
  ExchangeRate,
  ImportedHolding,
  Range,
  SectorReport,
  Ticker,
} from "../shared/api.ts";

const request = async (path: string, init?: RequestInit) => {
  const response = await fetch(path, init);
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as ApiError | null;
    throw new Error(body?.error ?? "通信に失敗しました");
  }
  return response;
};

const tickerPath = (symbol: string) => `/api/tickers/${encodeURIComponent(symbol)}`;

export const fetchTickers = async () => (await (await request("/api/tickers")).json()) as Ticker[];

export const addTicker = async (symbol: string) =>
  (await (await request(tickerPath(symbol), { method: "PUT" })).json()) as Ticker;

const sendJson = (path: string, method: string, body: unknown) =>
  request(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

export const updateHeld = async (symbol: string, held: boolean) =>
  (await (await sendJson(tickerPath(symbol), "PATCH", { held })).json()) as Ticker;

/** 保有株を置き換え、更新後の全銘柄を返す */
export const importHoldings = async (holdings: ImportedHolding[]) =>
  (await (await sendJson("/api/holdings", "PUT", holdings)).json()) as Ticker[];

export const deleteTicker = async (symbol: string) => {
  await request(tickerPath(symbol), { method: "DELETE" });
};

export const fetchChart = async (symbol: string, range: Range, signal: AbortSignal) =>
  (await (
    await request(`/api/charts/${encodeURIComponent(symbol)}?range=${range}`, { signal })
  ).json()) as ChartWithHigh;

export const fetchEps = async (symbol: string, signal: AbortSignal) =>
  (await (await request(`/api/eps/${encodeURIComponent(symbol)}`, { signal })).json()) as Eps;

export const fetchSectorReport = async (signal: AbortSignal) =>
  (await (await request("/api/sectors", { signal })).json()) as SectorReport;

/** 1 米ドルあたりの円 */
export const fetchUsdJpy = async () =>
  ((await (await request("/api/usd-jpy")).json()) as ExchangeRate).rate;
