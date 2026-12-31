import {
  type ApiError,
  type ChartWithHigh,
  type ExchangeRate,
  type Range,
  Ranges,
  type Ticker,
} from "../shared/api.ts";
import { loadAllTimeHigh } from "./allTimeHigh.ts";
import { loadChart } from "./charts.ts";
import { loadEps, refreshStaleEps } from "./eps.ts";
import { loadUsdJpy } from "./exchangeRate.ts";
import { parseHoldings, saveHoldings } from "./holdings.ts";
import { sendHoldingsReport } from "./holdingsReport.ts";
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

type TickerRow = {
  symbol: string;
  name: string;
  held: number;
  shares: number | null;
  averageCost: number | null;
};

const TickerColumns = "symbol, name, held, shares, average_cost AS averageCost";

const toTicker = ({ symbol, name, held, shares, averageCost }: TickerRow): Ticker => ({
  symbol,
  name,
  held: held === 1,
  holding: held === 1 && shares !== null && averageCost !== null ? { shares, averageCost } : null,
});

const readTickers = async (env: Env) => {
  const { results } = await env.DB.prepare(
    `SELECT ${TickerColumns} FROM tickers ORDER BY id`,
  ).all<TickerRow>();
  return results.map(toTicker);
};

const listTickers = async (env: Env) => Response.json(await readTickers(env));

const addTicker = async (env: Env, symbol: string) => {
  const found = await fetchYahooChart(symbol, "1mo");
  if (!found) return errorResponse(404, `${symbol} は見つかりませんでした`);
  if (found.currency !== "USD") return errorResponse(400, `${symbol} は米国株ではありません`);

  // 登録済みなら、保有状態はそのまま返す
  const row = await env.DB.prepare(
    `INSERT INTO tickers (symbol, name) VALUES (?, ?)
     ON CONFLICT (symbol) DO UPDATE SET name = excluded.name
     RETURNING ${TickerColumns}`,
  )
    .bind(symbol, found.name)
    .first<TickerRow>();
  if (!row) throw new Error(`${symbol} を保存できませんでした`);
  return Response.json(toTicker(row));
};

const updateTicker = async (env: Env, symbol: string, request: Request) => {
  const body = await request.json<{ held?: unknown } | null>().catch(() => null);
  if (typeof body?.held !== "boolean") {
    return errorResponse(400, "保有状態が正しくありません");
  }
  const row = await env.DB.prepare(
    `UPDATE tickers SET held = ? WHERE symbol = ? RETURNING ${TickerColumns}`,
  )
    .bind(body.held ? 1 : 0, symbol)
    .first<TickerRow>();
  return row ? Response.json(toTicker(row)) : errorResponse(404, `${symbol} は登録されていません`);
};

const importHoldings = async (env: Env, request: Request) => {
  const body = await request.json().catch(() => null);
  const holdings = parseHoldings(body, (symbol) => SymbolPattern.test(symbol));
  if (!holdings) return errorResponse(400, "保有株の内容が正しくありません");
  await saveHoldings(env.DB, holdings);
  return listTickers(env);
};

const deleteTicker = async (env: Env, symbol: string) => {
  // キャッシュは外部キーの ON DELETE CASCADE で消える
  await env.DB.prepare("DELETE FROM tickers WHERE symbol = ?").bind(symbol).run();
  return new Response(null, { status: 204 });
};

const getChart = async (env: Env, symbol: string, range: string | null) => {
  if (!isRange(range)) return errorResponse(400, "期間が正しくありません");
  const [chart, allTimeHigh] = await Promise.all([
    loadChart(env.DB, symbol, range),
    loadAllTimeHigh(env.DB, symbol),
  ]);
  return chart
    ? Response.json({ ...chart, allTimeHigh } satisfies ChartWithHigh)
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
  if (url.pathname === "/api/usd-jpy" && method === "GET") {
    return Response.json({ rate: await loadUsdJpy(env.DB) } satisfies ExchangeRate);
  }
  if (url.pathname === "/api/holdings" && method === "PUT") return importHoldings(env, request);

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
    if (match[1] === "tickers" && method === "PATCH") return updateTicker(env, symbol, request);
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

  async scheduled(controller, env) {
    // cloudflare.config.ts の triggers と揃える
    switch (controller.cron) {
      case "*/5 11 * * *":
        await refreshStaleEps(env.DB, env.SEC_CONTACT);
        break;
      case "0 22 * * *":
        await sendHoldingsReport(env.DB, await readTickers(env), env.DISCORD_WEBHOOK_URL);
        break;
      default:
        throw new Error(`${controller.cron} の処理がありません`);
    }
  },
} satisfies ExportedHandler<Env>;
