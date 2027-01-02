-- Additive, isolated candidate. Never apply to production before separate approval.
CREATE TABLE IF NOT EXISTS runner_email_identities (
 email_hash TEXT PRIMARY KEY NOT NULL,
 account_id TEXT NOT NULL UNIQUE REFERENCES runner_accounts(account_id) ON DELETE CASCADE,
 policy_version TEXT NOT NULL,
 verified_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS runner_email_google_proof (
 session_hash TEXT PRIMARY KEY NOT NULL REFERENCES runner_sessions(token_hash) ON DELETE CASCADE,
 expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS runner_email_google_proof_expiry ON runner_email_google_proof(expires_at);
CREATE TABLE IF NOT EXISTS runner_email_recovery (
 code_hash TEXT PRIMARY KEY NOT NULL,
 account_id TEXT NOT NULL UNIQUE REFERENCES runner_accounts(account_id) ON DELETE CASCADE,
 created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS runner_email_pending (
 token_hash TEXT PRIMARY KEY NOT NULL,
 browser_hash TEXT NOT NULL,
 email_hash TEXT NOT NULL,
 owner TEXT REFERENCES runner_accounts(account_id) ON DELETE CASCADE,
 link_session_hash TEXT REFERENCES runner_sessions(token_hash) ON DELETE CASCADE,
 old_email_hash TEXT,
 recovery_hash TEXT REFERENCES runner_email_recovery(code_hash) ON DELETE CASCADE,
 return_path TEXT NOT NULL,
 feedback_path TEXT,
 policy_version TEXT NOT NULL,
 expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS runner_email_pending_expiry ON runner_email_pending(expires_at);
CREATE INDEX IF NOT EXISTS runner_email_pending_destination ON runner_email_pending(email_hash);
CREATE TABLE IF NOT EXISTS runner_email_session_proof (
 session_hash TEXT PRIMARY KEY NOT NULL REFERENCES runner_sessions(token_hash) ON DELETE CASCADE,
 email_hash TEXT NOT NULL,
 expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS runner_email_session_proof_expiry ON runner_email_session_proof(expires_at);
CREATE TABLE IF NOT EXISTS runner_email_maintenance (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 status TEXT NOT NULL CHECK(status IN ('READY','HOLD')),
 checked_at INTEGER NOT NULL
);
