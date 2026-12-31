-- 証券会社の CSV から取り込んだ保有数量と平均取得単価(米ドル)。取り込んでいなければ NULL
ALTER TABLE tickers ADD COLUMN shares REAL;
ALTER TABLE tickers ADD COLUMN average_cost REAL;
