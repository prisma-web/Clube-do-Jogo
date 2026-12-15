CREATE TABLE neon_wakes (
  id TEXT PRIMARY KEY,
  due_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX neon_wakes_due_at ON neon_wakes(due_at);

ALTER TABLE push_outbox ADD COLUMN urgent INTEGER NOT NULL DEFAULT 0;
