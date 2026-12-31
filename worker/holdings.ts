import type { ImportedHolding } from "../shared/api.ts";

const MaxHoldings = 500;

const isPositive = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

/** 受け取った JSON を検証する。不正なら null */
export const parseHoldings = (
  body: unknown,
  isSymbol: (value: string) => boolean,
): ImportedHolding[] | null => {
  if (!Array.isArray(body) || body.length === 0 || body.length > MaxHoldings) return null;
  const valid = (body as Partial<ImportedHolding>[]).every(
    (item) =>
      typeof item?.symbol === "string" &&
      isSymbol(item.symbol) &&
      typeof item.name === "string" &&
      item.name.length <= 200 &&
      isPositive(item.shares) &&
      (isPositive(item.averageCost) || item.averageCost === 0),
  );
  return valid ? (body as ImportedHolding[]) : null;
};

/** 保有株を取り込んだ内容に置き換える */
export const saveHoldings = async (db: D1Database, holdings: ImportedHolding[]) => {
  const upsert = db.prepare(
    `INSERT INTO tickers (symbol, name, held, shares, average_cost) VALUES (?, ?, 1, ?, ?)
     ON CONFLICT (symbol) DO UPDATE
     SET held = 1, shares = excluded.shares, average_cost = excluded.average_cost`,
  );
  await db.batch([
    // 前に取り込んだ銘柄がなくなっていたら、売却したとみなす。手で「保有中」にした銘柄は変えない
    db
      .prepare(
        `UPDATE tickers SET held = 0, shares = NULL, average_cost = NULL
         WHERE shares IS NOT NULL AND symbol NOT IN (SELECT value FROM json_each(?))`,
      )
      .bind(JSON.stringify(holdings.map((holding) => holding.symbol))),
    ...holdings.map(({ symbol, name, shares, averageCost }) =>
      upsert.bind(symbol, name, shares, averageCost),
    ),
  ]);
};
