CREATE TABLE auth_email_codes (
  email_norm TEXT PRIMARY KEY,
  user_id TEXT REFERENCES auth_identities(user_id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL
);

CREATE INDEX auth_email_codes_expires_at ON auth_email_codes(expires_at);
