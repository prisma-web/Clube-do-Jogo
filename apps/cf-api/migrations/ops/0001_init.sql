CREATE TABLE auth_identities (
  user_id TEXT PRIMARY KEY,
  google_sub TEXT UNIQUE,
  email_norm TEXT NOT NULL UNIQUE,
  display_name TEXT,
  avatar_url TEXT,
  created_at TEXT NOT NULL,
  linked_at TEXT,
  legacy_link_allowed INTEGER NOT NULL DEFAULT 0 CHECK (legacy_link_allowed IN (0, 1))
);

CREATE TABLE auth_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES auth_identities(user_id) ON DELETE CASCADE,
  refresh_token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX auth_sessions_user_id ON auth_sessions(user_id);
CREATE INDEX auth_sessions_expires_at ON auth_sessions(expires_at);

CREATE TABLE auth_used_refresh_tokens (
  token_hash TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES auth_sessions(id) ON DELETE CASCADE,
  used_at TEXT NOT NULL
);

CREATE INDEX auth_used_refresh_tokens_session_id ON auth_used_refresh_tokens(session_id);

CREATE TABLE auth_oauth_states (
  state TEXT PRIMARY KEY,
  code_verifier TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('web', 'mobile')),
  redirect_uri TEXT NOT NULL,
  next_path TEXT,
  client_code_challenge TEXT,
  expires_at TEXT NOT NULL,
  CHECK ((platform = 'mobile') = (client_code_challenge IS NOT NULL))
);

CREATE INDEX auth_oauth_states_expires_at ON auth_oauth_states(expires_at);

CREATE TABLE auth_exchange_codes (
  code_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES auth_identities(user_id) ON DELETE CASCADE,
  client_code_challenge TEXT NOT NULL,
  user_agent TEXT,
  expires_at TEXT NOT NULL
);

CREATE INDEX auth_exchange_codes_expires_at ON auth_exchange_codes(expires_at);
