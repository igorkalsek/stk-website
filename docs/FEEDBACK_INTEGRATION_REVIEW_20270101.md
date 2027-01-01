# Izkušnje tekačev — isolated integration candidate, 1 January 2027

**Review gate: NOT approved for production.** This draft integrates the structured-feedback concept with the actual STK profile and existing Moj STK account route. No production SQL, secrets, binding, deployment, account, analytics event, public rating, mail, free-text comment, or external provider is changed. All fixtures and opinions are synthetic. Baseline: production source commit `5ac3088f37642e8bab2e49ecaa2e8beb3e9ca966`, tree `a5eff4e9bc99918841fdc75378e510d5b499bc69`.

## Candidate

- SL and EN archived race profiles: one optional structured answer (yes / qualified / no), discipline and positive/improvement themes, explicit self-declared participation and non-organiser statement. Guest can see approved aggregates but must use existing sign-in to submit. No stars, anonymous votes, public names or free text in this step.
- Existing account: exact same origin, session, CSRF context, account policy; independent bounded feedback-write quota; one record per edition/account; optimistic revision and unique generation avoid stale edit/delete across recreation. Edit, withdraw and export are independent of race achievements; account deletion cascades. Withdrawal does not require the collection flag or quota.
- Catalogue accepts only exact reviewed edition identity (year, row, date, title, locality, region, freshness; separate stable ID and snapshot version), and course for that edition. Current edition always has precedence; if unavailable, the profile may display only a prior summary from the existing verified bilingual edition-pair resolver (never a prior-year submission from a new edition). No date-only enrollment.
- Public aggregate schema explicitly allowlisted: below five hidden; 5–9 collecting marker; 10+ percentage of all respondents selecting “yes”; themes only from 20+, with at least five responses and at least five in complement. Wilson helper available, no ranking wiring. There is no live release generator; reviewed projection can be displayed only if fresh and not invalidated. Triggers invalidate on entry insert/edit/delete, cascade, edition/course updates. Expired entries suppress stale publication pending cleanup.
- Feedback from completed cards is a link to the correct archive profile. My Feedback offers edit (if open), withdrawal, and own export. Authentication handoff stores only a validated short-lived return path, never a draft/opinion; no automatic submission.

## Flags / isolation

All default OFF: `PUBLIC_STK_FEEDBACK_ENABLED`, `STK_FEEDBACK_STORAGE_READY`, `STK_FEEDBACK_COLLECT`, `STK_FEEDBACK_SUMMARIES`. Collection also requires exact `STK_FEEDBACK_POLICY_APPROVED=feedback-2027-v1`. Production must not set these before reviewed rollout. If later activated, turning collection and summaries OFF while leaving storage ready preserves access to owner withdrawal/export. Browser build flag off hides entry points; do not remove owner controls while real data exists without a separate plan.

Schema `src/server/feedback/schema-feedback.sql` is a candidate additive migration applied only to fresh local SQLite tests, not live D1. No new scheduling, binding, external storage or dependency.

## Reproduction and review

- `npm test`: PASS 1,299 existing tests.
- `npm run test:account-public`: existing + new feedback tests (22/22 PASS), executing actual account route with synthetic two-account provider and fresh SQLite. Test cases include flags, policy, account and origin, identity, future/REVIEW, stale snapshot, invalid course/payload, duplicate/retry, CAS and old generation, isolated export, withdrawal while OFF, account delete, aggregate invalidation, thresholds and expiry.
- `PUBLIC_STK_FEEDBACK_ENABLED=true PUBLIC_STK_GUIDED_DEFAULT=true PUBLIC_STK_RUNNER_ACCOUNT_ENABLED=true PUBLIC_STK_RUNNER_PROFILE_ENABLED=true PUBLIC_STK_TURNSTILE_SITE_KEY=1x00000000000000000000AA npm run build`: PASS actual STK static source (877 pages; 832 profiles checked).
- `STK_TEST_CHROME=1 STK_TEST_CATALOGUE=/path/to/approved-local-catalogue STK_TEST_SCREENSHOTS=/tmp/feedback-screens node tests/account/feedback.browser.mjs`: isolated native Chrome with local built pages, synthetic session/provider and actual server handler (all network intercepted). PASS 4/4: SL 320/390 px, EN 768/1440 px; guest → sign-in handoff → explicit submit → edit → withdraw, verified prior edition display without submission, future-date fail-closed, modal no horizontal overflow, no JS errors. Screenshots visually reviewed at 320/390/1440 px.
- Existing public site and runner-account behavior must remain unchanged when disabled.

## Not ready for launch: independent Astra review requested

1. Confirm real D1 consistency/semantics, account erasure atomicity and privacy guarantees (including caches, logs, status, export/withdraw and retention). SQLite proof is not D1 proof. Review race conditions around catalogue and manual aggregate release; test fail-closed behavior.
2. Before collecting real feedback: approved edition enrollment/identity workflow, trusted evidence of occurrence and post-race dates, verification expiry, discipline identities, actual policy/addendum and notices (SL/EN), age/legal review, deletion/retention job and operator runbook, anti-abuse/moderation policy. No real data now.
3. Before public summaries: implement reviewed aggregate publisher with transactions, suppression and retraction, abuse review, minimum sample and cross-edition/differencing checks; verify actual deployment, caches and kill switch. No live ranking, organizer reports, reviews/comments, public reviewer profiles, anonymous voting, incentives, or outreach. These are separate later decisions (and not simply hidden controls).
4. Independent acceptance: objective P0/P1/P2 findings, precise evidence/reproduction, minimal proposed fixes, explicit GO/NO-GO for next isolated stage only. No production or real accounts.
