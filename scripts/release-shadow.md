# DEV-063 • release completeness (advisory)

Run the normal build. The advisory hook never replaces the existing hard checks. Missing evidence is UNKNOWN. No API key, Drive grant, workflow, upload or publishing step. Keep all input files outside the checkout and dist. Never put them into a PUBLIC_ variable.

## Inputs

Supply STK_RELEASE_EVIDENCE as an absolute local path. Set STK_RELEASE_SHA256 to the SHA-256 of those exact bytes provided independently by the reviewer/trusted capture. A checksum binds bytes, it cannot authenticate their provenance. Do not have the build issue its own approvals. Only use direct complete reads at a stable Master revision and two fresh unpaginated Worker responses. The maximum age for each capture and generated_at is 60 minutes. UTC ISO timestamps end in Z.

The JSON object follows the executable fixture in tests/release-shadow.test.mjs.

- version = 1. master contains complete, revision, endRevision, at, counts (all nonempty records by year), hidden (ordered [row,status] arrays for NE by year) and rows (public only). Each public entry is [year as string, numeric physical row, ISO date, trimmed raw title, trimmed place, stable RACE_REGISTRY ID]. Empty or ambiguous IDs require REVIEW. Never invent them from row numbers.
- api contains 2026 and 2027, each with at and response. Retain source, sheet, generated_at, ok, row_count, any pagination/error indicators and data fields row, datum, naziv_prireditve, kraj, status_dogodka and vidno_v_javnem_koledarju. Never export private notes. Capture independently of the build.
- previous contains rows and receipt from the last independently confirmed publication. Initialize only after a manual comparison against production. approved is an array of {ref,change} with the actual approval reference and exact [old,new] tuples from changeSet. Withdrawal uses null as new. Do not auto-approve the diff. Confirm moves including displaced rows. New rows must match both sources.

## Verification

Run node --test tests/*.test.mjs in the full repository. For a focused check run node --test tests/build-verified.test.mjs tests/indexnow.test.mjs tests/release-shadow.test.mjs. Run node scripts/release-shadow.mjs from the checkout against an existing dist. After publication only, explicitly use --published with that same artifact and independently verified inputs. This is a sequential GET of every profile and two receipts on the fixed origin. No retry or writes. Budget it for the supervised pilot. A local rebuild generates another UUID, so it cannot stand in for the actual deployed artifact. If that artifact is unavailable keep UNKNOWN.

Exit 2 REVIEW, 3 UNKNOWN, 0 BUILD_MATCH or PUBLISHED_MATCH according to scope. A match also replays one deletion per edition. Before accepting a new baseline, confirm the intended build ID, no Master revision drift, PUBLISHED_MATCH and expected replay count. Carry the confirmed rows and receipt forward in existing private release evidence only. Never promote on a local match. Read-only shadow first. This module does not prove that all rendered copy, outbound links or unrelated features are correct.
