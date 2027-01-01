// Fixed anonymous aggregate action codes. Never attach a race, account, date,
// personal result, goal value, preference, region name or plan content.
export const RUNNER_DETAIL_FEATURES = [
  'season_milestone_viewed',
  'season_record_viewed',
  'season_result_added',
  'season_region_explored',
  'season_challenge_accepted',
  'season_year_compared',
  'planner_preview_generated',
  'planner_race_replaced',
  'planner_race_accepted',
  'planner_plan_applied',
  'feedback_form_open'
] as const;
export type RunnerDetailFeature = typeof RUNNER_DETAIL_FEATURES[number];
export const isRunnerDetailFeature = (value:unknown):value is RunnerDetailFeature =>
  typeof value==='string' && (RUNNER_DETAIL_FEATURES as readonly string[]).includes(value);
