CREATE TABLE kol_opinion_per_horizon (
  scope TEXT NOT NULL,
  subject TEXT NOT NULL,
  author TEXT NOT NULL,
  horizon TEXT NOT NULL CHECK (horizon IN ('短期','中期','长期','未注明')),
  posted_ms INTEGER NOT NULL,
  row_json TEXT NOT NULL,
  PRIMARY KEY (scope, subject, horizon, author)
) WITHOUT ROWID;
INSERT INTO kol_opinion_per_horizon (scope, subject, author, horizon, posted_ms, row_json)
SELECT scope, subject, author, json_extract(row_json, '$.horizon'), posted_ms, row_json FROM kol_opinion_latest;
DROP TABLE kol_opinion_latest;
ALTER TABLE kol_opinion_per_horizon RENAME TO kol_opinion_latest;
CREATE INDEX kol_opinion_recency ON kol_opinion_latest (posted_ms DESC);
