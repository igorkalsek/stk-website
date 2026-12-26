-- Additive nullable column. Run only if PRAGMA table_info(runner_profiles) confirms it is absent.
ALTER TABLE runner_profiles ADD COLUMN season_goals_json TEXT;
