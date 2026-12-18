CREATE TABLE IF NOT EXISTS minimax_sale_drafts (
  order_id TEXT PRIMARY KEY REFERENCES orders(id),
  status TEXT NOT NULL CHECK(status IN ('queued','sending','created','verified','blocked','attention','skipped')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  payload_json TEXT,
  external_id INTEGER UNIQUE CHECK(external_id IS NULL OR external_id>0),
  last_error TEXT
);
CREATE INDEX IF NOT EXISTS minimax_sale_drafts_queue ON minimax_sale_drafts(status,created_at);
