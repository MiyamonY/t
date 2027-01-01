-- セクターごとの騰落率のキャッシュ。常に 1 行だけ。data は shared/api.ts の SectorReport の JSON
CREATE TABLE sector_reports (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  fetched_at INTEGER NOT NULL,
  data TEXT NOT NULL
);
