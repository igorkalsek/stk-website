# Official race results: link-only edition catalogue

Owner approved 24 December 2026 after the 15-event pilot. No copy of athlete result records and no new service, storage, scheduled job, public personal-name index or personal performance record.

## Coverage and evidence

The 2026 public Master snapshot contains 300 confirmed, publicly visible races with dates before 24 December 2026. All 300 were compared to four central official archives (Protime current/full/legacy results calendar, Timing Ljubljana results listing, Prijavim.se 2026 result listings for road/trail/mountain/marathon, RFID meritve). Additional official federation/organizer archives (PGT, Gorenjska moj planet/TraceySport, ATD Savinjčan, European Athletics, local organizers) were checked. On the first-pass unmatched set, official links were checked where accessible; generic, registration-only, PDF-only, social or unavailable sources stay unverified. No guesses based on names or past editions. See `OFFICIAL-RESULTS-2026.csv` for one row per eligible edition, including unverified and date/cancellation evidence. The CSV describes the review, not a promise of complete results. Published links only in `src/data/official-results.ts`.

Results archive index labels/dates/city were compared with Master; direct URL availability checked with HTTP HEAD to avoid athlete result downloads. RaceResult returns 405 for HEAD; the actual event-level public page with correct date and Results tab was verified instead. Year-specific official archive entries can be stable across years but can still change location. For multi-year archives the result label includes the edition year. For multi-discipline events use separate links with clear discipline labels when appropriate; do not imply that one discipline is all results. PDFs remain at the original host; never download/republish participant records.

## UI and safeguarding

Public race profiles (SL/EN): amber Official results / Uradni rezultati action only for a past edition with exact year, Master row, date, title and place. If no verified URL, no additional button. Multiple results use a compact expandable chooser, not multiple oversized primary buttons. My season: a compact button below the completed stamp, based only on the verified resolved public race identity; no result link drawn from an unresolved snapshot. Existing registration, links, GPX, status, saved race and personal data contract are untouched. Links open original provider in a new tab; use existing external-link analytics action `official_results_click`, not counted as registration. No new tracking identifier or data fields.

## 2027 maintenance

Reuse the existing weekly STK review. Check only newly completed public confirmed events (exact edition identities), look first at the same event family’s verified 2026 provider and source URL from the catalogue, then the official event/organizer or central results archive. If not available, retry once in next weekly review; after that leave NOT_VERIFIED unless new evidence appears. Never inherit a 2026 URL into 2027. Record source URL, provider, check date and exact edition binding. Batch verified changes in one small catalogue-only change; follow current PR/production approval and QA workflow, don't perform separate rebuilds per race. No speculative new API or schema. During existing monthly broken-link audit check only active catalogue URLs, flag changed/inaccessible URLs and replace only after matching the same edition. 405 from a provider that does not support HEAD is not proof of broken link. Status 200 alone is not proof of correct edition; validate the event/date as well. If a race was cancelled, no results action. Review data conflicts separately.

For the first month of 2027, measure coverage among events reasonably expected to have official results, manual minutes, click count for the existing external action label, and visits to past race profiles. Do not equate result-link clicks with unique runners or proven repeat visits. Do not over-engineer before use is evidenced.

## 28 December 2026 — maintenance update

Two newly completed public editions (2026!272 Dolsko and 2026!273 Mengeš–Dobeno) added after exact Master/API and event-provider verification. Coverage is now 172 editions / 188 official links. The original 300-edition baseline above remains historical. The two additions are recorded in the CSV; official source URLs and check date are bound in the catalogue. No athlete records copied or published.


## Homepage results tab – publication date

`addedOn` is optional and records the date the edition was first added to the reviewed STK catalogue package, not `checked`. Set it only for demonstrably new catalogue editions when preparing the existing consolidated update. Keep it unchanged on rechecks or replacements; do not backfill old or unknown dates based on `checked`. On 28 December 2026 both editions 2026!272 and 2026!273 were first published in [PR #444](https://github.com/igorkalsek/stk-website/pull/444) (merged 28 Dec 2026). Their race date was 26 Dec 2026. On 29 December 2026, seven more current-season KZTL stage results and one Tek na Kalanov hrib result were added to the reviewed catalogue package. Other catalogue entries lack explicit addition evidence and are not shown as newly added.

The home tab shows up to three eligible published editions ordered by first addition date, with separately labelled race and addition dates. Resolve against the confirmed public edition in the same year; duplicate, changed, future, unverified or undated results fall back to the existing results archive. The homepage only links to the STK profile; provider links remain on the existing official-results action. No new analytics placement or data collection, no additional API or refresh job.

## 29 December 2026 — current KZTL season

Seven official 2026/27 stage result PDFs linked from the [organiser's current-season index](https://kalisce.com/blog/zimska-liga/) were verified against confirmed/public Master 2026 rows 261,269,311–315 (date, title, place). All seven returned HTTP HEAD 200 with application/pdf; no athlete result bodies copied. Added as link-only records from the current season, without carrying links into 2027. Reviewed coverage 180 editions / 196 official links. The CSV replaces earlier NOT_VERIFIED entries and adds newly eligible row 315. First-added package day is 2026-12-29, not a claim about when the organiser originally published the PDFs.

Tek na Kalanov hrib (2026!264, 6 Dec, Izlake): the [organiser's news page](https://sdizlake.si/novice) and event news ID 73 (`18-gorski-tek-na-kalanov-hrib-kal-nc-k`) identify the 18th race and link to its official results; public event news ID 70 links the exact STK profile. Current Master confirms the exact edition, and the linked PDF returned HEAD 200/application/pdf. No athlete data downloaded or copied. Added with the 29 Dec catalogue package; CSV updated.
