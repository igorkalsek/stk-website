-- Additive, empty-by-default candidate. Do not apply remotely without separate approval.
CREATE TABLE IF NOT EXISTS runner_directory_notice (
 account_id TEXT PRIMARY KEY NOT NULL REFERENCES runner_accounts(account_id) ON DELETE CASCADE,
 notice_version TEXT NOT NULL CHECK(notice_version='runner-directory-2027-v1'),
 accepted_at INTEGER NOT NULL CHECK(accepted_at>0),
 login_email_cipher TEXT
);
-- Prevent retention of a previous mailbox even if an old browser never reopens settings.
CREATE TRIGGER IF NOT EXISTS runner_directory_email_changed AFTER UPDATE OF email_hash ON runner_email_identities
 WHEN OLD.email_hash IS NOT NEW.email_hash
 BEGIN UPDATE runner_directory_notice SET login_email_cipher=NULL WHERE account_id=NEW.account_id; END;
CREATE TRIGGER IF NOT EXISTS runner_directory_email_unlinked AFTER DELETE ON runner_email_identities
 BEGIN UPDATE runner_directory_notice SET login_email_cipher=NULL WHERE account_id=OLD.account_id; END;
-- Existing opt-out remains authoritative; no hidden second contact address.
CREATE TRIGGER IF NOT EXISTS runner_directory_account_email_optout_insert AFTER INSERT ON runner_account_identity WHEN NEW.email_opt_out=1
 BEGIN UPDATE runner_directory_notice SET login_email_cipher=NULL WHERE account_id=NEW.account_id; END;
CREATE TRIGGER IF NOT EXISTS runner_directory_account_email_optout_update AFTER UPDATE OF email_opt_out ON runner_account_identity WHEN NEW.email_opt_out=1
 BEGIN UPDATE runner_directory_notice SET login_email_cipher=NULL WHERE account_id=NEW.account_id; END;
