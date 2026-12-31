-- 全期間の最高値(取引時間中の高値)のキャッシュ
CREATE TABLE all_time_highs (
  symbol TEXT PRIMARY KEY REFERENCES tickers (symbol) ON DELETE CASCADE,
  fetched_at INTEGER NOT NULL,
  price REAL NOT NULL
);
