// Privacy-minimal comparison of exactly the same actions for guests and signed-in runners.
export const RUNNER_AUDIENCE_ACTIONS = ['my_races_viewed','season_viewed','season_plan_generated','season_plan_saved'] as const;
export type RunnerAudienceAction = typeof RUNNER_AUDIENCE_ACTIONS[number];
export const isRunnerAudienceAction = (x:unknown):x is RunnerAudienceAction => typeof x==='string' && (RUNNER_AUDIENCE_ACTIONS as readonly string[]).includes(x);
export const RUNNER_AUDIENCE_MODES = ['guest','signed_in','unknown'] as const;
export type RunnerAudienceMode = typeof RUNNER_AUDIENCE_MODES[number];
export const isRunnerAudienceMode = (x:unknown):x is RunnerAudienceMode => typeof x==='string' && (RUNNER_AUDIENCE_MODES as readonly string[]).includes(x);
export const runnerAudienceMode = (mode:string):RunnerAudienceMode => mode==='account'?'signed_in':mode==='guest'?'guest':'unknown';
// A client hint never proves account identity. Unknown includes stale/contradictory sessions.
export function classifyRunnerAudience(mode:RunnerAudienceMode, hasSession:boolean, hasCredential:boolean):RunnerAudienceMode {
 if(mode==='signed_in'&&hasSession)return 'signed_in';
 if(mode==='guest'&&!hasSession&&!hasCredential)return 'guest';
 return 'unknown';
}
