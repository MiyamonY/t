-- 為替レートのキャッシュ。rate は 1 米ドルあたりの円
CREATE TABLE exchange_rates (
  pair TEXT PRIMARY KEY,
  fetched_at INTEGER NOT NULL,
  rate REAL NOT NULL
);
