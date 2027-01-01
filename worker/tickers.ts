import type { Ticker } from "../shared/api.ts";

export type TickerRow = {
  symbol: string;
  name: string;
  held: number;
  shares: number | null;
  averageCost: number | null;
};

export const TickerColumns = "symbol, name, held, shares, average_cost AS averageCost";

export const toTicker = ({ symbol, name, held, shares, averageCost }: TickerRow): Ticker => ({
  symbol,
  name,
  held: held === 1,
  holding: held === 1 && shares !== null && averageCost !== null ? { shares, averageCost } : null,
});

export const readTickers = async (db: D1Database) => {
  const { results } = await db
    .prepare(`SELECT ${TickerColumns} FROM tickers ORDER BY id`)
    .all<TickerRow>();
  return results.map(toTicker);
};

/** 登録されていなければ null */
export const findTicker = async (db: D1Database, id: number) => {
  const row = await db
    .prepare(`SELECT ${TickerColumns} FROM tickers WHERE id = ?`)
    .bind(id)
    .first<TickerRow>();
  return row && toTicker(row);
};
