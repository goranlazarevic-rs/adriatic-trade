CREATE TABLE IF NOT EXISTS minimax_refund_drafts (
  order_id TEXT PRIMARY KEY REFERENCES orders(id),
  original_pfr TEXT NOT NULL UNIQUE COLLATE NOCASE,
  source_id INTEGER NOT NULL CHECK(source_id>0),
  external_id INTEGER UNIQUE CHECK(external_id IS NULL OR (external_id>0 AND external_id<>source_id)),
  status TEXT NOT NULL CHECK(status IN ('sending','ready','attention')),
  updated_at TEXT NOT NULL
);
