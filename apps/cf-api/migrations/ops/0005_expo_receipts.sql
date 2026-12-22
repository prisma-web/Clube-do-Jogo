ALTER TABLE push_outbox ADD COLUMN expo_ticket_id TEXT;
ALTER TABLE push_outbox ADD COLUMN expo_push_token TEXT;
ALTER TABLE push_outbox ADD COLUMN delivered_at INTEGER;

CREATE INDEX push_outbox_receipts_due ON push_outbox(status, sent_at, id)
  WHERE expo_ticket_id IS NOT NULL AND delivered_at IS NULL;
