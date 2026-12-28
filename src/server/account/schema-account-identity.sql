-- Account support identity: separate from optional email-notification consent, never a mailing list.
CREATE TABLE IF NOT EXISTS runner_account_identity (
 account_id TEXT PRIMARY KEY NOT NULL REFERENCES runner_accounts(account_id) ON DELETE CASCADE,
 email_cipher TEXT,
 email_opt_out INTEGER NOT NULL DEFAULT 0 CHECK(email_opt_out IN (0,1)),
 CHECK(email_opt_out=0 OR email_cipher IS NULL)
);
