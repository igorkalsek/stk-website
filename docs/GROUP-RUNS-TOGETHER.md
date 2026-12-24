# Tecimo skupaj / Run together

The existing SL and EN group-run pages use the same `/group-runs` data feed. Regular groups are distinct from dated public social runs. Do not add social runs to the competitive race calendar or duplicate their entries.

## Data-only publishing

1. Verify the organizer's current public source, actual location, date, and any announced start/meeting time. Do not infer price, distance, time, or location. Do not recreate an expired announcement.
2. Add a row to `STK_SKUPINSKI_TEKI_RAW` using the existing columns; its `Tip` value for one-off social runs is exactly `enkratni skupinski tek`. `Kdaj` must be `YYYY-MM-DD` or `YYYY-MM-DD HH:mm` (local Slovenian time). Leave time out when unconfirmed. Keep the public source link in the existing link column.
3. Review the corresponding generated row in `STK_SKUPINSKI_TEKI`; do not overwrite its array formula columns A:M. Set N to `objavljeno` only when verified, and use S for concise public notes (optional ` || EN: ` delimiter before the English text). Keep evidence and review date in the existing editorial columns. Use existing hold/merge statuses to correct or withdraw an entry.
4. Check the existing PUBLIC sheet and `/group-runs` API, then both language pages. No code change or new deployment is required for subsequent date updates. The website ignores malformed dates and unsafe links, and automatically excludes past dated runs based on the Europe/Ljubljana calendar day. Regular group totals on the homepage exclude all dated runs. Past rows may remain in the underlying feed for history; they are not rendered as regular groups.

The tourism destination cards link to existing group filters, not to an independent STK-organized event. STK is a directory; participants check terms and possible changes directly with the organizer. Existing group submission flow remains available in Slovenian and is linked from the English page.
