import { type ApiError, type Range, Ranges, type Ticker } from "../shared/api.ts";
import { loadChart } from "./charts.ts";
import { loadEps } from "./eps.ts";
import { fetchYahooChart } from "./yahoo.ts";

const SymbolPattern = /^[A-Z][A-Z0-9-]{0,9}$/;

const errorResponse = (status: number, error: string) =>
  Response.json({ error } satisfies ApiError, { status });

const isRange = (value: string | null): value is Range => Ranges.some((range) => range === value);

/** Yahoo Finance の表記に揃える(BRK.B → BRK-B)。不正なら null */
const parseSymbol = (value: string) => {
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return null;
  }
  const symbol = decoded.trim().toUpperCase().replaceAll(".", "-");
  return SymbolPattern.test(symbol) ? symbol : null;
};

const listTickers = async (env: Env) => {
  const { results } = await env.DB.prepare(
    "SELECT symbol, name FROM tickers ORDER BY id",
  ).all<Ticker>();
  return Response.json(results);
};

const addTicker = async (env: Env, symbol: string) => {
  const found = await fetchYahooChart(symbol, "1mo");
  if (!found) return errorResponse(404, `${symbol} は見つかりませんでした`);
  if (found.currency !== "USD") return errorResponse(400, `${symbol} は米国株ではありません`);

  const ticker: Ticker = { symbol, name: found.name };
  await env.DB.prepare("INSERT INTO tickers (symbol, name) VALUES (?, ?) ON CONFLICT DO NOTHING")
    .bind(ticker.symbol, ticker.name)
    .run();
  return Response.json(ticker);
};

const deleteTicker = async (env: Env, symbol: string) => {
  // キャッシュは外部キーの ON DELETE CASCADE で消える
  await env.DB.prepare("DELETE FROM tickers WHERE symbol = ?").bind(symbol).run();
  return new Response(null, { status: 204 });
};

const getChart = async (env: Env, symbol: string, range: string | null) => {
  if (!isRange(range)) return errorResponse(400, "期間が正しくありません");
  const chart = await loadChart(env.DB, symbol, range);
  return chart
    ? Response.json(chart)
    : errorResponse(404, `${symbol} の株価が見つかりませんでした`);
};

const route = async (request: Request, env: Env) => {
  const url = new URL(request.url);
  const { method } = request;

  if (url.pathname === "/api/health") {
    // D1 に接続できることを確認する
    const row = await env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
    return Response.json({ db: row?.ok === 1 });
  }

  if (url.pathname === "/api/tickers" && method === "GET") return listTickers(env);

  const match = /^\/api\/(tickers|charts|eps)\/([^/]+)$/.exec(url.pathname);
  if (match) {
    const symbol = parseSymbol(match[2]);
    if (!symbol) return errorResponse(400, "ティッカーの形式が正しくありません");
    if (match[1] === "charts" && method === "GET") {
      return getChart(env, symbol, url.searchParams.get("range"));
    }
    if (match[1] === "eps" && method === "GET") {
      return Response.json(await loadEps(env.DB, symbol, env.SEC_CONTACT));
    }
    if (match[1] === "tickers" && method === "PUT") return addTicker(env, symbol);
    if (match[1] === "tickers" && method === "DELETE") return deleteTicker(env, symbol);
  }

  return errorResponse(404, "見つかりませんでした");
};

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (error) {
      console.error(error);
      return errorResponse(502, "データを取得できませんでした。時間をおいて再度お試しください");
    }
  },
} satisfies ExportedHandler<Env>;
