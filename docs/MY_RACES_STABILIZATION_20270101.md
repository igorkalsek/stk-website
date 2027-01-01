# DEV-074 — Moji teki 2.0, post-release stabilization

Owner-approved implementation on 1 January 2027. Base: `84099304697ffa37553d0e3426ec66ac0799d04a` (including private feedback promotion). Production remains unchanged until separate release approval.

## Five audit findings

1. Following is not a commitment. Following races are eligible proposals and become Planning only on explicit save. Existing Planning/Registered races are excluded from automatic picks and reserve their dates/month. A registered course cannot be changed by a proposal; an explicitly reselected Planning goal can be edited. Same-day conflict checks are applied against the current saved list before applying a proposal.
2. A public row key is not enough to establish identity. The saved title and edition date guard writes; conflicting or duplicate rows preserve the original saved reference. A unique same-title date change remains visible as a possible reschedule, not as permission to overwrite the stored edition. Repeated titles cannot establish rescheduling. Finder/profile actions and past-race picker reject conflicting identities. No new identity field, migration or Master change. User can manage the original record in My races; uncertain matches remain unresolved instead of being guessed.
3. Planner, personal recommendations and season/region discovery share actual Planning/Registered commitment dates and existing automatic eligibility rules. Generic one-click recommendations are conservative if a verified discipline date is unknown or conflicts. Manual selections remain available via ordinary race search and the existing dashboard conflict notices. Revalidate on seasonal acceptance; never automatically move an existing registration.
4. A family-only or mixed guest preference can be reviewed and copied into an unconfigured account by explicit confirmation. An established account's existing family choice is preserved; the current schema has only a boolean, so do not infer a missing value from false in an active profile. No automatic changes.
5. Empty guided My season has one primary action and a compact photographic hero. Year/archive selector and existing goal control remain; full passport, milestones, map and results appear after the first completed race. Also prevent close/year-switch race from reopening the past-picker.

## Feedback integration

The existing #472 read-only discovery, exact identity acceptance, private collection, opt-out and HOLD/expiry remain unchanged. An eligible completed event retains its single contextual feedback link in its card; other events and stale/mismatched editions do not gain it. No response submission or real-account write in the candidate browser tests. No changes to D1, collection flags, privacy, eligibility manifest, retention, public summaries, comments, organizer access, or promotion copy.

## Verification

- Unit regressions cover Following promotion, committed course preservation, explicit planned-goal edit, reused row, same-title date ambiguity, family transfer and recommendation eligibility.
- `tests/account/my-races-stabilization.browser.mjs`: 9 scenarios at SL 320/1440 and EN 390/768 using sealed public-catalogue and synthetic account contexts; no actual account writes. The existing runner-account CI invokes it after the guided regression suite.
- Existing browser and feedback regressions remain; explicit synthetic feedback test fixture only, no production response. Exact production-like build and CI are required before approving release.
- No extra service, storage, permissions, schedule or cost.

After approved production publication: audit the end-to-end runner journeys across SL/EN, mobile and desktop, focusing on feedback prompts after genuine completion or results viewing. Evaluate only contextually relevant, non-repeating prompts with clear runner benefit and existing private safeguards. No new public scores, notifications, outreach or social posts without separate scope/approval. Measure aggregate adoption on 14 January and then over 6–8 active weeks rather than infer actual value immediately.

### CI overlap correction

The public GET deduplication suite exposed homepage behavior when a Master row is reused. Keep the original saved reference visible on Moj STK with an explicit mismatch warning and a safe link back to its year, without a countdown or registration deadline from the wrong event. The existing request-refresh tests now exercise a same-title date revision rather than asserting that an unrelated title replaces a saved event. An additional SL/EN browser scenario checks that a reused row does not overwrite the original save or show the new event.
