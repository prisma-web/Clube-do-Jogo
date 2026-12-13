CREATE TABLE push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  disabled_at INTEGER
);

CREATE INDEX push_subscriptions_user_id ON push_subscriptions(user_id);
CREATE INDEX push_subscriptions_disabled_at ON push_subscriptions(disabled_at);

CREATE TABLE native_push_installations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  installation_id TEXT NOT NULL,
  expo_push_token TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('android', 'ios')),
  app_version TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  disabled_at INTEGER,
  UNIQUE (user_id, installation_id)
);

CREATE INDEX native_push_installations_user_id ON native_push_installations(user_id);
CREATE INDEX native_push_installations_disabled_at ON native_push_installations(disabled_at);
CREATE UNIQUE INDEX native_push_installations_active_token ON native_push_installations(expo_push_token) WHERE disabled_at IS NULL;

CREATE TABLE push_outbox (
  id TEXT PRIMARY KEY,
  event_key TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('web', 'expo')),
  user_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reminder_id TEXT,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'leased', 'sent', 'failed', 'dead', 'canceled')),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  next_attempt_at INTEGER NOT NULL,
  lease_until INTEGER,
  lease_token TEXT,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  sent_at INTEGER,
  UNIQUE (event_key, channel, target_id)
);

CREATE INDEX push_outbox_status_next_attempt_at ON push_outbox(status, next_attempt_at);
CREATE INDEX push_outbox_lease_until ON push_outbox(lease_until);
CREATE INDEX push_outbox_lease_token ON push_outbox(lease_token);
CREATE INDEX push_outbox_target ON push_outbox(channel, target_id);
CREATE INDEX push_outbox_reminder_id ON push_outbox(reminder_id) WHERE reminder_id IS NOT NULL;
CREATE INDEX push_outbox_updated_at ON push_outbox(updated_at);

CREATE TABLE meeting_reminders (
  id TEXT PRIMARY KEY,
  meeting_id TEXT NOT NULL,
  club_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'default',
  remind_at INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  url TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  sent_at INTEGER,
  canceled_at INTEGER,
  UNIQUE (meeting_id, user_id, kind, remind_at)
);

CREATE INDEX meeting_reminders_due ON meeting_reminders(sent_at, canceled_at, remind_at);
CREATE INDEX meeting_reminders_user_id ON meeting_reminders(user_id);
CREATE INDEX meeting_reminders_canceled_at ON meeting_reminders(canceled_at);

CREATE TABLE push_state (
  state_key TEXT PRIMARY KEY,
  value_text TEXT,
  sequence INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  last_op_id TEXT
);

CREATE INDEX push_state_updated_at ON push_state(updated_at);
