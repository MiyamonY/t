import type { Chart, Range } from "../shared/api.ts";
import { fetchYahooChart } from "./yahoo.ts";

const CacheSeconds = 5 * 60;

const readCache = async (db: D1Database, symbol: string, range: Range) => {
  const data = await db
    .prepare("SELECT data FROM charts WHERE symbol = ? AND range = ?")
    .bind(symbol, range)
    .first<string>("data");
  return data === null ? null : (JSON.parse(data) as Chart);
};

const writeCache = async (db: D1Database, chart: Chart) => {
  // 取得中に銘柄が削除されていたら保存しない
  await db
    .prepare(
      `INSERT INTO charts (symbol, range, fetched_at, data)
       SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM tickers WHERE symbol = ?1)
       ON CONFLICT (symbol, range) DO UPDATE
       SET fetched_at = excluded.fetched_at, data = excluded.data`,
    )
    .bind(chart.symbol, chart.range, chart.fetchedAt, JSON.stringify(chart))
    .run();
};

/** D1 のキャッシュが新しければそれを、古ければ取得し直して返す。銘柄がなければ null */
export const loadChart = async (db: D1Database, symbol: string, range: Range) => {
  const cached = await readCache(db, symbol, range);
  if (cached && Date.now() / 1000 - cached.fetchedAt < CacheSeconds) return cached;

  try {
    const found = await fetchYahooChart(symbol, range);
    if (!found) return null;
    await writeCache(db, found.chart);
    return found.chart;
  } catch (error) {
    if (!cached) throw error;
    // 取得できないときは、古くても最後に取得した値を返す
    console.error(error);
    return cached;
  }
};
