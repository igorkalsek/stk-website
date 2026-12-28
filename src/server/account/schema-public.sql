-- Production candidate only. Apply solely to a new empty EU runner account database after approval.
CREATE TABLE IF NOT EXISTS runner_accounts (
  account_id TEXT PRIMARY KEY NOT NULL,
  subject_hash TEXT UNIQUE NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
  payload TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_active_at INTEGER NOT NULL DEFAULT 0,
  policy_version TEXT NOT NULL DEFAULT '',
  policy_seen_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS runner_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES runner_accounts(account_id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS runner_session_owner ON runner_sessions(account_id);
CREATE INDEX IF NOT EXISTS runner_session_expiry ON runner_sessions(expires_at);
CREATE TABLE IF NOT EXISTS runner_oauth_pending (
  state_hash TEXT PRIMARY KEY NOT NULL,
  browser_hash TEXT NOT NULL,
  nonce TEXT NOT NULL,
  verifier TEXT NOT NULL,
  return_path TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS runner_oauth_expiry ON runner_oauth_pending(expires_at);
CREATE INDEX IF NOT EXISTS runner_account_last_active ON runner_accounts(last_active_at);
CREATE TABLE IF NOT EXISTS runner_public_rate (
 kind TEXT NOT NULL,
 bucket INTEGER NOT NULL,
 rate_key TEXT NOT NULL,
 hits INTEGER NOT NULL CHECK(hits>=1),
 expires_at INTEGER NOT NULL,
 PRIMARY KEY(kind,bucket,rate_key)
);
CREATE INDEX IF NOT EXISTS runner_public_rate_expiry ON runner_public_rate(expires_at);
CREATE TABLE IF NOT EXISTS runner_public_daily (
 day INTEGER NOT NULL,
 kind TEXT NOT NULL,
 total INTEGER NOT NULL CHECK(total>=1),
 PRIMARY KEY(day,kind)
);
-- Additive migration. No mutation of existing accounts or private race payloads.
CREATE TABLE IF NOT EXISTS runner_profiles (
 account_id TEXT PRIMARY KEY NOT NULL REFERENCES runner_accounts(account_id) ON DELETE CASCADE,
 revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
 preferences TEXT NOT NULL DEFAULT '{"version":1,"distanceBuckets":[],"surfaceCategories":[],"regions":[],"familyFriendly":false,"active":false}',
 display_name TEXT CHECK(display_name IS NULL OR length(display_name) BETWEEN 1 AND 60),
 season_goals_json TEXT,
 contact_cipher TEXT,
 alerts INTEGER NOT NULL DEFAULT 0 CHECK(alerts IN(0,1)),
 news INTEGER NOT NULL DEFAULT 0 CHECK(news IN(0,1)),
 consent_version TEXT,
 consent_at INTEGER,
 CHECK((contact_cipher IS NOT NULL AND (alerts=1 OR news=1) AND consent_version IS NOT NULL AND consent_at IS NOT NULL) OR (contact_cipher IS NULL AND alerts=0 AND news=0 AND consent_version IS NULL AND consent_at IS NULL))
);

-- Account support identity: separate from optional email-notification consent, never a mailing list.
CREATE TABLE IF NOT EXISTS runner_account_identity (
 account_id TEXT PRIMARY KEY NOT NULL REFERENCES runner_accounts(account_id) ON DELETE CASCADE,
 email_cipher TEXT,
 email_opt_out INTEGER NOT NULL DEFAULT 0 CHECK(email_opt_out IN (0,1)),
 CHECK(email_opt_out=0 OR email_cipher IS NULL)
);
