-- Additive migration. Prior feedback retains its original topics and purpose.
ALTER TABLE feedback_entry ADD COLUMN future_use TEXT CHECK(future_use IS NULL OR future_use='feedback-aggregate-2027-v1');
ALTER TABLE feedback_entry ADD COLUMN strength_detail TEXT CHECK(strength_detail IS NULL OR strength_detail IN ('value','organization','route','safety','support','communication','experience','race_services'));
ALTER TABLE feedback_entry ADD COLUMN improve_detail TEXT CHECK(improve_detail IS NULL OR improve_detail IN ('value','organization','route','safety','support','communication','experience','race_services'));
CREATE TRIGGER feedback_future_use_immutable BEFORE UPDATE OF future_use ON feedback_entry
 WHEN OLD.future_use IS NOT NEW.future_use BEGIN SELECT RAISE(ABORT,'immutable purpose'); END;
CREATE TRIGGER feedback_topic_version_insert BEFORE INSERT ON feedback_entry
 WHEN (NEW.future_use IS NULL AND (NEW.strength_detail IS NOT NULL OR NEW.improve_detail IS NOT NULL))
 OR (NEW.future_use IS NOT NULL AND (NEW.strength IS NOT NULL OR NEW.improve IS NOT NULL))
 BEGIN SELECT RAISE(ABORT,'inconsistent topic version'); END;
CREATE TRIGGER feedback_topic_version_update BEFORE UPDATE OF strength,improve,strength_detail,improve_detail ON feedback_entry
 WHEN (NEW.future_use IS NULL AND (NEW.strength_detail IS NOT NULL OR NEW.improve_detail IS NOT NULL))
 OR (NEW.future_use IS NOT NULL AND (NEW.strength IS NOT NULL OR NEW.improve IS NOT NULL))
 BEGIN SELECT RAISE(ABORT,'inconsistent topic version'); END;
-- Public release semantics require independent review of the new purpose/cohort.
CREATE TRIGGER feedback_new_cohort_no_legacy_release BEFORE INSERT ON feedback_release
 WHEN EXISTS(SELECT 1 FROM feedback_entry WHERE edition_uid=NEW.edition_uid AND future_use IS NOT NULL)
 BEGIN SELECT RAISE(ABORT,'new cohort requires separately approved release method'); END;
