/** キューに積むタスク。tickerId は tickers テーブルの id */
export type Task =
  /** 1 銘柄の EPS を更新する */
  | { type: "refresh-eps"; tickerId: number }
  /** 保有株の合計の損益を通知する。全銘柄をまとめて扱うため、tickerId はない */
  | { type: "report-total"; tickerId: null }
  /** 保有中の 1 銘柄の損益とグラフを通知する */
  | { type: "report-holding"; tickerId: number };
