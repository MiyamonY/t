import type { Eps } from "../shared/api.ts";
import { fetchCik, fetchEpsFacts, trailingEps } from "./sec.ts";
import { fetchSplits } from "./yahoo.ts";

/** 開示を取得して保存する。knownCik は、調べたことがなければ null */
const fetchAndSaveEps = async (
  db: D1Database,
  symbol: string,
  knownCik: number | null,
  contact: string,
): Promise<Eps> => {
  const cik = knownCik ?? (await fetchCik(symbol, contact));
  const [facts, splits] =
    cik === null ? [[], []] : await Promise.all([fetchEpsFacts(cik, contact), fetchSplits(symbol)]);
  const now = new Date();
  const eps = { symbol, ...trailingEps(facts, splits, now.toISOString().slice(0, 10)) };

  // 取得中に銘柄が削除されていたら保存しない
  await db
    .prepare(
      `INSERT INTO eps (symbol, fetched_at, eps, period_end, cik)
       SELECT ?1, ?2, ?3, ?4, ?5 WHERE EXISTS (SELECT 1 FROM tickers WHERE symbol = ?1)
       ON CONFLICT (symbol) DO UPDATE
       SET fetched_at = excluded.fetched_at, eps = excluded.eps,
           period_end = excluded.period_end, cik = excluded.cik`,
    )
    .bind(symbol, Math.floor(now.getTime() / 1000), eps.eps, eps.periodEnd, cik)
    .run();
  return eps;
};

/** 保存済みの EPS を返す。追加した直後などでまだなければ取得する */
export const loadEps = async (db: D1Database, symbol: string, contact: string): Promise<Eps> => {
  const saved = await db
    .prepare("SELECT symbol, eps, period_end AS periodEnd FROM eps WHERE symbol = ?")
    .bind(symbol)
    .first<Eps>();
  return saved ?? fetchAndSaveEps(db, symbol, null, contact);
};

/** 保存済みの EPS を最新の開示で更新する。失敗したときは前の値が残る */
export const refreshEps = async (db: D1Database, symbol: string, contact: string) => {
  const cik = await db
    .prepare("SELECT cik FROM eps WHERE symbol = ?")
    .bind(symbol)
    .first<number>("cik");
  await fetchAndSaveEps(db, symbol, cik, contact);
};
