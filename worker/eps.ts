import type { Eps } from "../shared/api.ts";
import { fetchCik, fetchEpsFacts, trailingEps } from "./sec.ts";
import { fetchSplits } from "./yahoo.ts";

// 前日の確認から 24 時間たつ前に起動しても対象になるよう、短めにする
const RefreshSeconds = 20 * 60 * 60;
// 無料プランの CPU 時間(10ms)と外部へのリクエスト数(50 回)に収まる件数
const RefreshBatchSize = 5;

/** 開示を取得して保存する。knownCik は、調べたことがなければ null */
const refreshEps = async (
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
  return saved ?? refreshEps(db, symbol, null, contact);
};

/** その日まだ確認していない銘柄の EPS を、古い順に一部だけ更新する */
export const refreshStaleEps = async (db: D1Database, contact: string) => {
  const { results } = await db
    .prepare(
      `SELECT tickers.symbol, eps.cik FROM tickers LEFT JOIN eps USING (symbol)
       WHERE eps.fetched_at IS NULL OR eps.fetched_at < ?
       ORDER BY eps.fetched_at LIMIT ?`,
    )
    .bind(Math.floor(Date.now() / 1000) - RefreshSeconds, RefreshBatchSize)
    .all<{ symbol: string; cik: number | null }>();

  for (const { symbol, cik } of results) {
    try {
      await refreshEps(db, symbol, cik, contact);
    } catch (error) {
      // 前の値を残し、次の起動でもう一度試す
      console.error(`${symbol} の EPS を更新できませんでした`, error);
    }
  }
};
