// フロントエンドと Worker の両方で使う API の型

export const Ranges = ["5y", "1y", "3mo", "1mo", "7d", "1d"] as const;
export type Range = (typeof Ranges)[number];

/** averageCost は 1 株あたりの平均取得単価(米ドル) */
export type Holding = { shares: number; averageCost: number };

export type Ticker = {
  symbol: string;
  name: string;
  /** 保有中かどうか */
  held: boolean;
  /** 保有中で、CSV から取り込んでいるときだけある */
  holding: Holding | null;
};

/** CSV から取り込む保有株 */
export type ImportedHolding = Holding & { symbol: string; name: string };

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

/** allTimeHigh は全期間の最高値。取得できなければ null */
export type ChartWithHigh = Chart & { allTimeHigh: number | null };

/** 直近 12 ヶ月の希薄化後 EPS。開示がなければ null */
export type Eps = {
  symbol: string;
  eps: number | null;
  /** 12 ヶ月の最終日(YYYY-MM-DD) */
  periodEnd: string | null;
};

/** rate は 1 米ドルあたりの円 */
export type ExchangeRate = { rate: number };

/** セクターと業種の騰落率を見る期間 */
export const Spans = ["1w", "2w", "1mo", "3mo"] as const;
export type Span = (typeof Spans)[number];

/** symbol は値動きを調べる ETF。changes は 0.01 が 1% */
export type Performance = { symbol: string; name: string; changes: Record<Span, number> };

export type SectorReport = {
  /** 取得した時刻。UNIX 時間(秒) */
  fetchedAt: number;
  /** 騰落の基準にした取引日。UNIX 時間(秒) */
  since: Record<Span, number>;
  benchmark: Performance;
  sectors: (Performance & { industries: Performance[] })[];
};

export type ApiError = { error: string };
