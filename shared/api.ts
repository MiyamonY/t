// フロントエンドと Worker の両方で使う API の型

export const Ranges = ["5y", "1y", "3mo", "1mo", "7d", "1d"] as const;
export type Range = (typeof Ranges)[number];

/** held は保有中かどうか */
export type Ticker = { symbol: string; name: string; held: boolean };

/** time は UNIX 時間(秒) */
export type PricePoint = { time: number; price: number };

export type Chart = {
  symbol: string;
  range: Range;
  price: number;
  /** 騰落の基準。1 日は前日の終値、ほかは期間の最初の値 */
  basePrice: number;
  /** 取得した時刻。UNIX 時間(秒) */
  fetchedAt: number;
  points: PricePoint[];
};

/** 直近 12 ヶ月の希薄化後 EPS。開示がなければ null */
export type Eps = {
  symbol: string;
  eps: number | null;
  /** 12 ヶ月の最終日(YYYY-MM-DD) */
  periodEnd: string | null;
};

export type ApiError = { error: string };
