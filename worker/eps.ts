import type { Eps } from "../shared/api.ts";
import { fetchEpsFacts, trailingEps } from "./sec.ts";
import { fetchSplits } from "./yahoo.ts";

const CacheSeconds = 24 * 60 * 60;

type Row = { fetchedAt: number; eps: number | null; periodEnd: string | null };

const fetchEps = async (symbol: string, contact: string): Promise<Eps> => {
  const [facts, splits] = await Promise.all([fetchEpsFacts(symbol, contact), fetchSplits(symbol)]);
  return { symbol, ...trailingEps(facts, splits, new Date().toISOString().slice(0, 10)) };
};

/** D1 のキャッシュが新しければそれを、古ければ取得し直して返す */
export const loadEps = async (db: D1Database, symbol: string, contact: string): Promise<Eps> => {
  const now = Math.floor(Date.now() / 1000);
  const row = await db
    .prepare(
      "SELECT fetched_at AS fetchedAt, eps, period_end AS periodEnd FROM eps WHERE symbol = ?",
    )
    .bind(symbol)
    .first<Row>();
  const cached = row && { symbol, eps: row.eps, periodEnd: row.periodEnd };
  if (cached && now - row.fetchedAt < CacheSeconds) return cached;

  try {
    const eps = await fetchEps(symbol, contact);
    // 取得中に銘柄が削除されていたら保存しない
    await db
      .prepare(
        `INSERT INTO eps (symbol, fetched_at, eps, period_end)
         SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM tickers WHERE symbol = ?1)
         ON CONFLICT (symbol) DO UPDATE
         SET fetched_at = excluded.fetched_at, eps = excluded.eps, period_end = excluded.period_end`,
      )
      .bind(symbol, now, eps.eps, eps.periodEnd)
      .run();
    return eps;
  } catch (error) {
    if (!cached) throw error;
    // 取得できないときは、古くても最後に取得した値を返す
    console.error(error);
    return cached;
  }
};
