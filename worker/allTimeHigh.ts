import { fetchAllTimeHigh } from "./yahoo.ts";

const CacheSeconds = 24 * 60 * 60;

/** 全期間の最高値。1 日キャッシュするため、その後に更新された分は今の株価と比べて補うこと。取得できなければ null */
export const loadAllTimeHigh = async (db: D1Database, symbol: string): Promise<number | null> => {
  const now = Math.floor(Date.now() / 1000);
  const cached = await db
    .prepare("SELECT price, fetched_at AS fetchedAt FROM all_time_highs WHERE symbol = ?")
    .bind(symbol)
    .first<{ price: number; fetchedAt: number }>();
  if (cached && now - cached.fetchedAt < CacheSeconds) return cached.price;

  try {
    const price = await fetchAllTimeHigh(symbol);
    if (price === null) return null;
    // 取得中に銘柄が削除されていたら保存しない
    await db
      .prepare(
        `INSERT INTO all_time_highs (symbol, fetched_at, price)
         SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM tickers WHERE symbol = ?1)
         ON CONFLICT (symbol) DO UPDATE
         SET fetched_at = excluded.fetched_at, price = excluded.price`,
      )
      .bind(symbol, now, price)
      .run();
    return price;
  } catch (error) {
    // 最高値がなくても、株価は表示できるようにする
    console.error(symbol, error);
    return cached?.price ?? null;
  }
};
