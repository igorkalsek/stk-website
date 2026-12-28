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
