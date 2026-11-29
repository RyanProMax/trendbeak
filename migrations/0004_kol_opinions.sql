CREATE TABLE IF NOT EXISTS kol_opinion_latest (
  scope TEXT NOT NULL,
  subject TEXT NOT NULL,
  author TEXT NOT NULL,
  posted_ms INTEGER NOT NULL,
  row_json TEXT NOT NULL,
  PRIMARY KEY (scope, subject, author)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS kol_opinion_recency ON kol_opinion_latest (posted_ms DESC);
