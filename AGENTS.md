# STK Website Agent Rules

- Google Sheets remains the master data source.
- The website must read public event data through the existing STK Cloudflare Worker API only.
- Do not connect directly to Google Sheets.
- Do not create a database, persistence layer, or data warehouse for the website unless explicitly requested.
- Do not create admin, login, authentication, or role-management features unless explicitly requested.
- Do not implement custom voting logic unless explicitly requested; use the public API where needed.
- Keep Slovene copy natural, concise, and practical.
- Keep the design mobile-friendly and easy to scan.
- AI imagery: provide the minimum disclosure required for the specific use, where users encounter the imagery. Use short, legible, discreet typography and link to existing credits or sources when relevant. Avoid decorative badges, repeated disclosures and interference with navigation or functionality. Preserve transparency, accessibility and applicable source or licence requirements for standalone images and new entry points.
- Prefer plain CSS and readable Astro components for this MVP.
- Do not modify unrelated files.
- For race start-times maintenance, follow `docs/AUD-STR-01_PHASE2.md`: the optional final `Štarti:` line in Master `opombe_javne` is entered only for individually verified, complete current-edition programs. For partial programmes, use the separate documented `Program disciplin:` format and show verified facts without inferring unknowns, including distinct names for equal-distance starts. Preserve single-start timed exports (DEV-064) and all-day multi-start exports.
- Do not require a structured start program for every new race, infer it from old notes, or introduce a new Master column, sheet, or Worker API solely to support this display. Data updates use the existing verified STK Operations DIRECT/read-back process; code changes remain Draft PRs until owner approval.
- For PRs that introduce significant user-facing functionality, update the shared STK News list in `src/components/HomeNews.astro` in Slovene and English when the change warrants a release note. Technical fixes, refactoring, and minor visual changes do not belong in STK News.
