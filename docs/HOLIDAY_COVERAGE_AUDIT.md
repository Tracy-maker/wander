# Internal holiday coverage audit

This report replaces manual city-by-city spot checks with a repeatable country and year audit. The browser still uses WanderWhiz's reviewed TypeScript calendar. There is no Python, third-party holiday API, API key, scraper, or candidate publication on the app's request path.

The **Holiday coverage audit** workflow runs on Monday at **17:17 UTC** (Tuesday **03:17 AEST / 04:17 AEDT** in Melbourne), or manually from Actions; changes to relevant data-source and audit paths also run it on pull requests and on pushes to the default release branch, including the initial merge. GitHub schedules run on the default branch after merge and may be delayed. The current and following UTC years are audited. A failed install or generator error fails the job; unsupported and empty provider calendars appear as explicit statuses. The same job runs the optional Events source audit with its JSON output when `scripts/audit-event-source-coverage.mts` is present. If absent, it reports Events as unavailable, not audited. The artifact and Actions summary do not update production data. The workflow has read-only repository permissions and uploads no account or itinerary data.

## Run a focused audit locally

Requires the repo's Node.js 22.18+ (or Node 24), Python 3.12, and the IANA `zone.tab` normally installed at `/usr/share/zoneinfo/zone.tab` on Linux. Set `HOLIDAY_ZONE_TAB` to a compatible file where needed. Install the repo's dependencies and the pinned audit requirements in a virtualenv.

```sh
npm ci
python -m pip install -r scripts/holiday-coverage/requirements.txt
python -m unittest discover -s scripts/holiday-coverage -p 'test_*.py'
node scripts/holiday-coverage/export-baseline.mjs 2026 2027 |
  python scripts/holiday-coverage/audit_holiday_coverage.py --baseline - --years 2026 2027 --countries ID AU CN
```

Omit `--countries` to audit all 249 [ISO 3166-1](https://www.iso.org/iso-3166-country-codes.html) entries, including unsupported territories. The baseline calls the actual app calendar for IANA representative locations, the built-in app catalog, and a few explicit regression probes. This is sampling, not a claim to verify each city. The pinned MIT [Python holidays](https://github.com/vacanza/holidays) provider contributes default national public-holiday rules, labelled **unverified**. It does not provide verified local calendars, Indonesian collective leave, or China make-up workdays in this audit.

Use the JSON report to triage unsupported providers, locations with no published dates, and candidate dates absent in at least one sample. Compare official government schedules before adding missing records; fix the national or statutory subdivision scope rather than treating time zone as jurisdiction. A date match alone does not verify the name, type, or applicability. Known source warnings travel with the report.
