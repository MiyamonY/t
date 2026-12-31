import { fetchUsdJpy } from "./yahoo.ts";

const CacheSeconds = 5 * 60;
const Pair = "USDJPY";

/** 1 米ドルあたりの円。取得できないときは、古くても最後に取得した値を返す */
export const loadUsdJpy = async (db: D1Database): Promise<number> => {
  const now = Math.floor(Date.now() / 1000);
  const cached = await db
    .prepare("SELECT rate, fetched_at AS fetchedAt FROM exchange_rates WHERE pair = ?")
    .bind(Pair)
    .first<{ rate: number; fetchedAt: number }>();
  if (cached && now - cached.fetchedAt < CacheSeconds) return cached.rate;

  try {
    const rate = await fetchUsdJpy();
    await db
      .prepare(
        `INSERT INTO exchange_rates (pair, fetched_at, rate) VALUES (?, ?, ?)
         ON CONFLICT (pair) DO UPDATE SET fetched_at = excluded.fetched_at, rate = excluded.rate`,
      )
      .bind(Pair, now, rate)
      .run();
    return rate;
  } catch (error) {
    if (!cached) throw error;
    console.error(error);
    return cached.rate;
  }
};
