-- Additive candidate migration. Do not apply to production or an existing shared test DB.
-- Use a fresh local synthetic runner database for acceptance tests.
CREATE TABLE feedback_edition (
  edition_uid TEXT PRIMARY KEY NOT NULL,
  year INTEGER NOT NULL CHECK(year BETWEEN 2026 AND 2099),
  master_row INTEGER NOT NULL CHECK(master_row >= 2),
  snapshot_version TEXT NOT NULL,
  title TEXT NOT NULL,
  event_date TEXT NOT NULL,
  event_place TEXT NOT NULL,
  event_region TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('open','review','closed')),
  opens_at INTEGER NOT NULL,
  closes_at INTEGER NOT NULL CHECK(closes_at > opens_at),
  verified_until INTEGER NOT NULL,
  UNIQUE(year, master_row)
);
CREATE TABLE feedback_course (
  edition_uid TEXT NOT NULL REFERENCES feedback_edition(edition_uid),
  course_uid TEXT NOT NULL,
  label_sl TEXT NOT NULL,
  label_en TEXT NOT NULL,
  PRIMARY KEY(edition_uid,course_uid)
);
CREATE TABLE feedback_entry (
  edition_uid TEXT NOT NULL REFERENCES feedback_edition(edition_uid),
  account_id TEXT NOT NULL REFERENCES runner_accounts(account_id) ON DELETE CASCADE,
  course_uid TEXT,
  answer TEXT NOT NULL CHECK(answer IN ('yes','qualified','no')),
  strength TEXT CHECK(strength IN ('course','markings','aid','atmosphere','access','info')),
  improve TEXT CHECK(improve IN ('course','markings','aid','atmosphere','access','info')),
  evidence TEXT NOT NULL DEFAULT 'self' CHECK(evidence='self'),
  state TEXT NOT NULL DEFAULT 'accepted' CHECK(state IN ('accepted','hold','rejected')),
  policy_version TEXT NOT NULL CHECK(policy_version='feedback-2027-v1'),
  generation TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>=1),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL CHECK(updated_at>=created_at),
  expires_at INTEGER NOT NULL CHECK(expires_at>created_at),
  PRIMARY KEY(edition_uid,account_id),
  FOREIGN KEY(edition_uid,course_uid) REFERENCES feedback_course(edition_uid,course_uid)
);
CREATE INDEX feedback_entry_owner ON feedback_entry(account_id);
CREATE INDEX feedback_entry_expiry ON feedback_entry(expires_at);
-- Only explicitly reviewed aggregates qualify for release. No individual row is public.
CREATE TABLE feedback_release (
  edition_uid TEXT PRIMARY KEY NOT NULL REFERENCES feedback_edition(edition_uid),
  snapshot_version TEXT NOT NULL,
  payload TEXT NOT NULL,
  published_at INTEGER NOT NULL,
  valid_until INTEGER NOT NULL CHECK(valid_until>published_at)
);
-- Invalidate synchronously on every mutation, including first insertion and cascading account deletion.
CREATE TRIGGER feedback_insert_invalidates AFTER INSERT ON feedback_entry BEGIN
  DELETE FROM feedback_release WHERE edition_uid=NEW.edition_uid;
END;
CREATE TRIGGER feedback_update_invalidates AFTER UPDATE ON feedback_entry BEGIN
  DELETE FROM feedback_release WHERE edition_uid=OLD.edition_uid OR edition_uid=NEW.edition_uid;
END;
CREATE TRIGGER feedback_delete_invalidates AFTER DELETE ON feedback_entry BEGIN
  DELETE FROM feedback_release WHERE edition_uid=OLD.edition_uid;
END;
CREATE TRIGGER feedback_edition_update_invalidates AFTER UPDATE ON feedback_edition BEGIN
  DELETE FROM feedback_release WHERE edition_uid=OLD.edition_uid OR edition_uid=NEW.edition_uid;
END;
CREATE TRIGGER feedback_course_insert_invalidates AFTER INSERT ON feedback_course BEGIN
  DELETE FROM feedback_release WHERE edition_uid=NEW.edition_uid;
END;
CREATE TRIGGER feedback_course_update_invalidates AFTER UPDATE ON feedback_course BEGIN
  DELETE FROM feedback_release WHERE edition_uid=OLD.edition_uid OR edition_uid=NEW.edition_uid;
END;
CREATE TRIGGER feedback_course_delete_invalidates AFTER DELETE ON feedback_course BEGIN
  DELETE FROM feedback_release WHERE edition_uid=OLD.edition_uid;
END;
