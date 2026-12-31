-- SEC の開示から計算した EPS のキャッシュ。開示のない銘柄は eps が NULL になる
CREATE TABLE eps (
  symbol TEXT PRIMARY KEY REFERENCES tickers (symbol) ON DELETE CASCADE,
  fetched_at INTEGER NOT NULL,
  eps REAL,
  period_end TEXT
);
