-- Additive, nullable; safe for old frontends, no backfill or new data source.
-- Run only when PRAGMA table_info(runner_profiles) confirms the column is absent.
ALTER TABLE runner_profiles ADD COLUMN display_name TEXT CHECK(display_name IS NULL OR length(display_name) BETWEEN 1 AND 60);
