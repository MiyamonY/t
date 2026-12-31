CREATE TABLE tickers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  symbol TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);

-- 取得した株価のキャッシュ。data は shared/api.ts の Chart の JSON
CREATE TABLE charts (
  symbol TEXT NOT NULL REFERENCES tickers (symbol) ON DELETE CASCADE,
  range TEXT NOT NULL,
  fetched_at INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (symbol, range)
);
