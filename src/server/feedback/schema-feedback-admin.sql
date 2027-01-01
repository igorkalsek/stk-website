-- Additive, reviewed migration only. Existing responses never get an identity marker.
ALTER TABLE feedback_entry ADD COLUMN admin_notice TEXT CHECK(admin_notice IS NULL OR admin_notice='feedback-admin-2027-v1');
CREATE TRIGGER feedback_admin_notice_immutable BEFORE UPDATE OF admin_notice ON feedback_entry
 WHEN OLD.admin_notice IS NOT NEW.admin_notice
 BEGIN SELECT RAISE(ABORT,'immutable admin notice'); END;
-- Count only committed new responses, not edits, retry responses, or reads.
-- This is an anonymous operational aggregate, not a per-user event stream.
CREATE TRIGGER feedback_submission_daily AFTER INSERT ON feedback_entry
 BEGIN
 INSERT INTO runner_public_daily(day,kind,total) VALUES(CAST(NEW.created_at/86400 AS INTEGER),'public:feedback_submitted',1)
 ON CONFLICT(day,kind) DO UPDATE SET total=total+1;
 DELETE FROM runner_public_daily WHERE kind IN ('public:feedback_submitted','public:feedback_impressions','public:feedback_clicks') AND day<CAST(NEW.created_at/86400 AS INTEGER)-90;
 END;
