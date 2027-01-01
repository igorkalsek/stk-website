-- Candidate only. Fresh synthetic SQLite until isolated D1 and explicit migration approval.
-- Stable edition, append-only sealed snapshot, versioned data approval; never store public JSON.
CREATE TABLE feedback_edition (
 edition_uid TEXT PRIMARY KEY NOT NULL,
 race_id TEXT NOT NULL,
 canonical_date TEXT NOT NULL CHECK(date(canonical_date,'+0 days') IS NOT NULL AND date(canonical_date,'+0 days')=canonical_date),
 current_snapshot TEXT,
 state TEXT NOT NULL DEFAULT 'review' CHECK(state IN ('open','review','closed')),
 opens_at INTEGER NOT NULL,
 closes_at INTEGER NOT NULL CHECK(closes_at>opens_at),
 verified_at INTEGER NOT NULL,
 verified_until INTEGER NOT NULL CHECK(verified_until>verified_at),
 proof_url TEXT NOT NULL CHECK(length(proof_url)>0),
 completed_at INTEGER NOT NULL CHECK(completed_at<=opens_at),
 data_version INTEGER NOT NULL DEFAULT 0 CHECK(data_version>=0),
 UNIQUE(race_id,canonical_date),
 FOREIGN KEY(edition_uid,current_snapshot) REFERENCES feedback_snapshot(edition_uid,snapshot_version)
);
CREATE TABLE feedback_snapshot (
 edition_uid TEXT NOT NULL REFERENCES feedback_edition(edition_uid),
 snapshot_version TEXT NOT NULL,
 year INTEGER NOT NULL CHECK(year BETWEEN 2026 AND 2099),
 master_row INTEGER NOT NULL CHECK(master_row>=2),
 title TEXT NOT NULL,
 event_date TEXT NOT NULL CHECK(date(event_date,'+0 days') IS NOT NULL AND date(event_date,'+0 days')=event_date AND substr(event_date,1,4)=CAST(year AS TEXT)),
 event_place TEXT NOT NULL,
 event_region TEXT NOT NULL,
 sealed INTEGER NOT NULL DEFAULT 0 CHECK(sealed IN (0,1)),
 PRIMARY KEY(edition_uid,snapshot_version)
);
CREATE INDEX feedback_snapshot_identity ON feedback_snapshot(year,master_row,event_date,title,event_place,event_region);
CREATE TABLE feedback_course (
 edition_uid TEXT NOT NULL,
 snapshot_version TEXT NOT NULL,
 course_uid TEXT NOT NULL,
 label_sl TEXT NOT NULL,
 label_en TEXT NOT NULL,
 PRIMARY KEY(edition_uid,snapshot_version,course_uid),
 FOREIGN KEY(edition_uid,snapshot_version) REFERENCES feedback_snapshot(edition_uid,snapshot_version)
);
-- Explicit, verified aliases of a sealed snapshot. No automatic transfer or matching.
CREATE TABLE feedback_alias (
 edition_uid TEXT NOT NULL,
 snapshot_version TEXT NOT NULL,
 year INTEGER NOT NULL CHECK(year BETWEEN 2026 AND 2099),
 master_row INTEGER NOT NULL CHECK(master_row>=2),
 title TEXT NOT NULL,
 event_date TEXT NOT NULL CHECK(date(event_date,'+0 days') IS NOT NULL AND date(event_date,'+0 days')=event_date AND substr(event_date,1,4)=CAST(year AS TEXT)),
 event_place TEXT NOT NULL,
 event_region TEXT NOT NULL,
 proof_url TEXT NOT NULL CHECK(length(proof_url)>0),
 verified_until INTEGER NOT NULL,
 PRIMARY KEY(year,master_row,event_date,title,event_place,event_region),
 FOREIGN KEY(edition_uid,snapshot_version) REFERENCES feedback_snapshot(edition_uid,snapshot_version)
);
-- A missing/stale/failed lease can never permit new collection. The operator is not a public endpoint.
CREATE TABLE feedback_maintenance (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 state TEXT NOT NULL CHECK(state IN ('hold','ready')),
 run_id TEXT NOT NULL,
 checked_at INTEGER NOT NULL CHECK(checked_at>=0),
 valid_until INTEGER NOT NULL CHECK(valid_until>=checked_at AND valid_until<=checked_at+86400),
 CHECK(state='hold' OR valid_until>checked_at)
);
INSERT INTO feedback_maintenance VALUES(1,'hold','initial',0,0);
CREATE TABLE feedback_actor (
 account_id TEXT PRIMARY KEY REFERENCES runner_accounts(account_id) ON DELETE CASCADE,
 create_epoch INTEGER NOT NULL DEFAULT 0 CHECK(create_epoch>=0),
 data_version INTEGER NOT NULL DEFAULT 0 CHECK(data_version>=0)
);
CREATE TABLE feedback_entry (
 edition_uid TEXT NOT NULL,
 snapshot_version TEXT NOT NULL,
 account_id TEXT NOT NULL REFERENCES runner_accounts(account_id) ON DELETE CASCADE,
 course_uid TEXT,
 answer TEXT NOT NULL CHECK(answer IN ('yes','qualified','no')),
 strength TEXT CHECK(strength IN ('course','markings','aid','atmosphere','access','info')),
 improve TEXT CHECK(improve IN ('course','markings','aid','atmosphere','access','info')),
 evidence TEXT NOT NULL DEFAULT 'self' CHECK(evidence='self'),
 state TEXT NOT NULL DEFAULT 'accepted' CHECK(state IN ('accepted','hold','rejected')),
 policy_version TEXT NOT NULL CHECK(policy_version='feedback-2027-v2'),
 generation TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>=1),
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL CHECK(updated_at>=created_at),
 expires_at INTEGER NOT NULL CHECK(expires_at>created_at),
 PRIMARY KEY(edition_uid,account_id),
 FOREIGN KEY(edition_uid,snapshot_version) REFERENCES feedback_snapshot(edition_uid,snapshot_version),
 FOREIGN KEY(edition_uid,snapshot_version,course_uid) REFERENCES feedback_course(edition_uid,snapshot_version,course_uid)
);
CREATE INDEX feedback_entry_owner ON feedback_entry(account_id,edition_uid);
CREATE INDEX feedback_entry_expiry ON feedback_entry(expires_at);
-- One irreversible publication authorization per edition. Row retained even when superseded.
CREATE TABLE feedback_release (
 edition_uid TEXT PRIMARY KEY REFERENCES feedback_edition(edition_uid),
 snapshot_version TEXT NOT NULL,
 data_version INTEGER NOT NULL,
 method_version TEXT NOT NULL CHECK(method_version='bands-2027-v1'),
 policy_version TEXT NOT NULL CHECK(policy_version='feedback-2027-v2'),
 published_at INTEGER NOT NULL,
 valid_until INTEGER NOT NULL CHECK(valid_until>published_at),
 FOREIGN KEY(edition_uid,snapshot_version) REFERENCES feedback_snapshot(edition_uid,snapshot_version)
);
CREATE TRIGGER feedback_edition_identity_immutable BEFORE UPDATE OF edition_uid,race_id,canonical_date ON feedback_edition
 BEGIN SELECT RAISE(ABORT,'immutable edition identity'); END;
CREATE TRIGGER feedback_initial_snapshot_date BEFORE INSERT ON feedback_snapshot
 WHEN NOT EXISTS(SELECT 1 FROM feedback_snapshot s WHERE s.edition_uid=NEW.edition_uid)
 AND NOT EXISTS(SELECT 1 FROM feedback_edition e WHERE e.edition_uid=NEW.edition_uid AND e.canonical_date=NEW.event_date)
 BEGIN SELECT RAISE(ABORT,'initial edition date mismatch'); END;
CREATE TRIGGER feedback_snapshot_immutable BEFORE UPDATE ON feedback_snapshot
 WHEN OLD.sealed=1 OR NEW.sealed<>1 OR OLD.edition_uid<>NEW.edition_uid OR OLD.snapshot_version<>NEW.snapshot_version
 OR OLD.year<>NEW.year OR OLD.master_row<>NEW.master_row OR OLD.title<>NEW.title OR OLD.event_date<>NEW.event_date OR OLD.event_place<>NEW.event_place OR OLD.event_region<>NEW.event_region
 BEGIN SELECT RAISE(ABORT,'immutable snapshot'); END;
CREATE TRIGGER feedback_snapshot_no_delete BEFORE DELETE ON feedback_snapshot BEGIN SELECT RAISE(ABORT,'immutable snapshot'); END;
CREATE TRIGGER feedback_course_sealed BEFORE INSERT ON feedback_course
 WHEN NOT EXISTS(SELECT 1 FROM feedback_snapshot s WHERE s.edition_uid=NEW.edition_uid AND s.snapshot_version=NEW.snapshot_version AND s.sealed=0)
 BEGIN SELECT RAISE(ABORT,'sealed snapshot'); END;
CREATE TRIGGER feedback_course_no_edit BEFORE UPDATE ON feedback_course BEGIN SELECT RAISE(ABORT,'immutable course'); END;
CREATE TRIGGER feedback_course_no_delete BEFORE DELETE ON feedback_course BEGIN SELECT RAISE(ABORT,'immutable course'); END;
CREATE TRIGGER feedback_edition_version_guard BEFORE UPDATE OF data_version ON feedback_edition
 WHEN NEW.data_version<>OLD.data_version+1 BEGIN SELECT RAISE(ABORT,'monotone version'); END;
CREATE TRIGGER feedback_edition_snapshot_guard BEFORE UPDATE OF current_snapshot ON feedback_edition
 WHEN OLD.state<>'review' AND OLD.current_snapshot IS NOT NEW.current_snapshot
 BEGIN SELECT RAISE(ABORT,'review required'); END;
CREATE TRIGGER feedback_edition_reopen_guard BEFORE UPDATE OF state ON feedback_edition
 WHEN NEW.state='open' AND EXISTS(SELECT 1 FROM feedback_release r WHERE r.edition_uid=OLD.edition_uid)
 BEGIN SELECT RAISE(ABORT,'already released'); END;
CREATE TRIGGER feedback_edition_open_guard BEFORE UPDATE OF current_snapshot,state ON feedback_edition
 WHEN NEW.state IN ('open','closed') AND NOT EXISTS(SELECT 1 FROM feedback_snapshot s WHERE s.edition_uid=NEW.edition_uid AND s.snapshot_version=NEW.current_snapshot AND s.sealed=1)
 BEGIN SELECT RAISE(ABORT,'unsealed snapshot'); END;
CREATE TRIGGER feedback_edition_insert_guard BEFORE INSERT ON feedback_edition
 WHEN NEW.state<>'review' OR NEW.current_snapshot IS NOT NULL
 BEGIN SELECT RAISE(ABORT,'enroll in review first'); END;
CREATE TRIGGER feedback_alias_guard BEFORE INSERT ON feedback_alias
 WHEN NOT EXISTS(SELECT 1 FROM feedback_snapshot s JOIN feedback_edition e USING(edition_uid) WHERE s.edition_uid=NEW.edition_uid AND s.snapshot_version=NEW.snapshot_version AND s.sealed=1 AND e.state='review' AND s.year=NEW.year AND s.event_date=NEW.event_date)
 BEGIN SELECT RAISE(ABORT,'alias needs reviewed same edition'); END;
CREATE TRIGGER feedback_alias_no_edit BEFORE UPDATE ON feedback_alias BEGIN SELECT RAISE(ABORT,'re-review alias'); END;
CREATE TRIGGER feedback_alias_no_delete_live BEFORE DELETE ON feedback_alias
 WHEN NOT EXISTS(SELECT 1 FROM feedback_edition e WHERE e.edition_uid=OLD.edition_uid AND e.state='review')
 BEGIN SELECT RAISE(ABORT,'re-review alias'); END;
CREATE TRIGGER feedback_entry_identity_immutable BEFORE UPDATE OF edition_uid,snapshot_version,account_id,generation,created_at,expires_at,policy_version ON feedback_entry
 WHEN OLD.edition_uid<>NEW.edition_uid OR OLD.snapshot_version<>NEW.snapshot_version OR OLD.account_id<>NEW.account_id OR OLD.generation<>NEW.generation OR OLD.created_at<>NEW.created_at OR OLD.expires_at<>NEW.expires_at OR OLD.policy_version<>NEW.policy_version
 BEGIN SELECT RAISE(ABORT,'immutable response identity'); END;
CREATE TRIGGER feedback_insert_invalidates AFTER INSERT ON feedback_entry BEGIN
 UPDATE feedback_edition SET data_version=data_version+1 WHERE edition_uid=NEW.edition_uid;
 INSERT INTO feedback_actor(account_id,data_version) VALUES(NEW.account_id,1) ON CONFLICT(account_id) DO UPDATE SET data_version=data_version+1;
END;
CREATE TRIGGER feedback_update_invalidates AFTER UPDATE ON feedback_entry BEGIN
 UPDATE feedback_edition SET data_version=data_version+1 WHERE edition_uid=OLD.edition_uid;
 INSERT INTO feedback_actor(account_id,data_version) VALUES(OLD.account_id,1) ON CONFLICT(account_id) DO UPDATE SET data_version=data_version+1;
END;
CREATE TRIGGER feedback_delete_invalidates AFTER DELETE ON feedback_entry BEGIN
 UPDATE feedback_edition SET data_version=data_version+1 WHERE edition_uid=OLD.edition_uid;
 -- When an entire account is deleted no tombstone or account reference survives.
 INSERT INTO feedback_actor(account_id,create_epoch,data_version) SELECT account_id,1,1 FROM runner_accounts WHERE account_id=OLD.account_id
 ON CONFLICT(account_id) DO UPDATE SET create_epoch=create_epoch+1,data_version=data_version+1;
END;
CREATE TRIGGER feedback_edition_update_invalidates AFTER UPDATE OF current_snapshot,state,opens_at,closes_at,verified_at,verified_until,proof_url,completed_at ON feedback_edition BEGIN
 UPDATE feedback_edition SET data_version=data_version+1 WHERE edition_uid=OLD.edition_uid;
END;
CREATE TRIGGER feedback_alias_insert_invalidates AFTER INSERT ON feedback_alias BEGIN UPDATE feedback_edition SET data_version=data_version+1 WHERE edition_uid=NEW.edition_uid; END;
CREATE TRIGGER feedback_alias_delete_invalidates AFTER DELETE ON feedback_alias BEGIN UPDATE feedback_edition SET data_version=data_version+1 WHERE edition_uid=OLD.edition_uid; END;
CREATE TRIGGER feedback_release_no_edit BEFORE UPDATE ON feedback_release BEGIN SELECT RAISE(ABORT,'one release per edition'); END;
CREATE TRIGGER feedback_release_no_delete BEFORE DELETE ON feedback_release BEGIN SELECT RAISE(ABORT,'one release per edition'); END;
CREATE TRIGGER feedback_release_guard BEFORE INSERT ON feedback_release
 WHEN NOT EXISTS(
  SELECT 1 FROM feedback_edition e JOIN feedback_snapshot s ON s.edition_uid=e.edition_uid AND s.snapshot_version=e.current_snapshot
  JOIN feedback_entry f ON f.edition_uid=e.edition_uid AND f.snapshot_version=s.snapshot_version
  WHERE e.edition_uid=NEW.edition_uid AND e.current_snapshot=NEW.snapshot_version AND e.data_version=NEW.data_version AND e.state='closed'
  AND e.closes_at<=NEW.published_at AND e.completed_at<=NEW.published_at AND e.verified_at>=e.completed_at AND e.verified_at<=NEW.published_at AND e.verified_until>=NEW.valid_until AND s.sealed=1
  AND f.state='accepted' AND f.policy_version=NEW.policy_version AND f.expires_at>NEW.published_at
  AND NOT EXISTS(SELECT 1 FROM feedback_entry bad WHERE bad.edition_uid=e.edition_uid AND bad.snapshot_version=s.snapshot_version AND bad.state='accepted' AND (bad.created_at<e.opens_at OR bad.updated_at>=e.closes_at OR bad.updated_at>NEW.published_at OR bad.created_at>bad.updated_at))
  AND NOT EXISTS(SELECT 1 FROM feedback_entry old WHERE old.edition_uid=e.edition_uid AND old.snapshot_version=s.snapshot_version AND old.state='accepted' AND old.expires_at<=NEW.published_at)
  GROUP BY e.edition_uid HAVING count(*)>=20 AND SUM(f.answer='yes')>=5 AND count(*)-SUM(f.answer='yes')>=5 AND MIN(f.expires_at)>=NEW.valid_until
 )
 BEGIN SELECT RAISE(ABORT,'stale or ineligible release'); END;
CREATE TRIGGER feedback_actor_monotone BEFORE UPDATE ON feedback_actor
 WHEN NEW.account_id<>OLD.account_id OR NEW.create_epoch<OLD.create_epoch OR NEW.create_epoch>OLD.create_epoch+1 OR NEW.data_version<>OLD.data_version+1
 BEGIN SELECT RAISE(ABORT,'monotone response epoch'); END;
CREATE TRIGGER feedback_actor_no_reset BEFORE DELETE ON feedback_actor
 WHEN EXISTS(SELECT 1 FROM runner_accounts WHERE account_id=OLD.account_id)
 BEGIN SELECT RAISE(ABORT,'account epoch cannot be reset'); END;
