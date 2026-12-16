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

## From an audit gap to a reviewable holiday row

The weekly job also writes `holiday-official-review.json`, separate from Events/Festivals data. Review is by country and year. Date-only candidate gaps remain `needs_official_source`; an approved authority link appears when available, and unverified candidates cannot enter `runtime_candidates`. Official rows already matched by name, kind, and source in all app samples are listed separately. Samples never establish legal jurisdiction or complete calendar coverage.

For a missing or conflicting date, check an actual national authority publication. Put one reviewed JSON snapshot per country/year in `scripts/holiday-coverage/official-snapshots`, using the Bhutan example. Add explicitly reviewed official domains in `national-authorities.json` before adding a new country. Record the source URL, exact page or table, check date and confirmed type. This stage verifies schema, the approved host, scope and record consistency; it does not fetch the site or prove a manual review happened. A provisional date, city-specific date or unauthorised source cannot pass the national gate. Confirmed collective leave remains a separate type, not a public holiday.

The publication step is `python scripts/holiday-coverage/generate_reviewed_national_index.py`. It batches the reviewed data by ISO jurisdiction and year into the TypeScript index that both Agenda and the Events gateway use. Commit the reviewed snapshots and generated index together; CI checks reproducibility. The generator only reads reviewed snapshots and the authority registry, never raw Python holiday candidates. A green weekly audit does not merge, update, or deploy anything. Live events and tourist festivals follow a separate source path, not these holiday snapshots.

### Country and region source inventory

The same workflow artifact now also contains `country-region-inventory.json`.
Read it as a **triage list**, not a claim that all holidays, events or transit are
covered in any country.

- Holidays: each ISO country/territory and checked year is queried directly
  without a city or timezone; an existing representative-location sample is
  shown separately where the app uses local profiles. This does not promote
  candidate dates or prove a national calendar is complete.
- Events: summarize only identified, already sampled cities. A provider planned
  for those samples is not a country-wide feed or an observed event. Link-only
  directories and global-only fallback remain visible.
- Transit: an optional offline `route-capability-evidence.json` can combine
  an observed public capability manifest with explicit sourced ISO country or
  subdivision assignments. The report does not infer countries from IDs,
  geography or provider names. A region is not a province-wide service. No
  current mapped observation means unknown, not a coverage gap. A dated source
  can be marked stale only after its cited end date.

The report is stdlib-only and introduces no data store, live requests, new
schedule or publishing action. Missing input artifacts become unknown rather
than zero coverage. For local use, run the existing baseline and event exports
and pass their JSON paths to
`python scripts/holiday-coverage/country_inventory.py --help`.

Optional routing input format (illustrative only, not a live observation):

```json
{
  "schema": 1,
  "observed_on": "2026-12-15",
  "manifest": {"version": 1, "regions": [{"id": "example", "modes": ["transit"]}]},
  "mappings": [
    {
      "region_id": "example",
      "country": "AU",
      "region_code": "AU-VIC",
      "source": "https://example.invalid/explicit-jurisdiction"
    }
  ]
}
```

Capture the public manifest unchanged, with its date. `region_code` is optional;
a region can have multiple explicit jurisdictions. When available add
`valid_through` (ISO date) and `validity_evidence` (HTTPS source URL) to a mapping.
No credentials, user coordinates or private trip data belong in the optional file.

### 2026-12-17 AEDT: offline coverage added to the Agenda runtime

Same baseline export before and after, across the 249 ISO entries (not all cities, and not a complete calendar claim):

| App-output measure | 2026 | 2027 |
|---|---:|---:|
| At least one entry in a representative location, all app holiday kinds | 33 → 42 | 28 → 34 |
| At least one public, observed or holiday-period date in a representative location | 32 → 41 | 27 → 33 |
| Country/territory-only lookup returned an entry, with no city/time zone hint | 7 → 16 | 5 → 11 |

Reviewed additions: Bermuda, Isle of Man, Jersey, Luxembourg, Macao and Mauritius for both years; Cook Islands, Cayman Islands and Malta for 2026. The snapshots retain dates, names, source URLs and review dates, not copied articles. Macao includes the obligatory Article 44 dates only, not public-employee leave, and provisionally announced Eid dates were not promoted from the Mauritius notices. Unresolved substitutions or future dates are not inferred. Existing regional overlays still apply only in scope; a new national index entry does not imply a verified local calendar.

Events measures remain distinct. The source inventory reports the number of sampled city/date windows with a planned additional provider, not how many have events. The separate live spot-check reports payload responses (including partial and stale), cities with structurally usable listings (with both sampled and responded denominators), and matched/assessed/applicable official-positive examples separately for holidays and events. Known-positive matches do not estimate the accuracy of unreviewed rows or imply complete event coverage. New offline snapshots neither consume provider calls nor constitute a live upstream success.

### 2026-12-17 AEDT: second reviewed national batch (local acceptance)

Reused the same national publisher, with dated official calendars and legal
schedules for Austria, Czechia, Fiji, Gibraltar, Slovakia and Tonga in both
years, plus Iceland and Zimbabwe’s annual gazetted schedule in 2026. These are
172 reviewed rows, not a claim of 169 newly displayed holidays (Fiji previously
had extra entries and matching overlaps). We retain short holiday facts with
attribution, not copies of the source pages or documents.

| App-output measure, same 249-entry inventory | 2026 | 2027 |
|---|---:|---:|
| At least one representative-location entry, any holiday kind | 42 → 49 | 34 → 39 |
| At least one representative-location public, observed or period date | 41 → 48 | 33 → 38 |
| At least one entry from country-only lookup | 16 → 24 | 11 → 17 |

No subdivision completeness claim. Fiji gains real calendar dates without
gaining a place in the first measure because it was already reported there.
Slovakia’s two 2026 public-holiday working days are excluded and restored for
2027 only. Gibraltar’s 2026 provisional June date, Iceland’s part-day December
closures, and Tonga’s disputed 2027 Boxing Day dates are excluded. Zimbabwe’s
annual schedule does not establish coverage of later special proclamations.
The shared Agenda gateway test uses actual holiday records and a fixture only
for the independent events provider, without outbound API calls.

### Offline rules in the Agenda

The existing pinned python-holidays package produces a bounded current-year plus
five future years calendar. It runs at build/data-review time, not in the
browser or at request time. Agenda presents these results as **Rule-based
estimate** when the selected location and year have no existing reviewed
records. Do not treat estimated days as official confirmations, use them to
promise closures, or infer that unmarked dates are ordinary business days.
Existing approved and provisional records, and their review labels, retain
precedence for their full matching location/year to avoid inserting uncertain
exceptions or translation duplicates.

The Events API leaves its prior `holidays` field unchanged and separately
returns `holidayEstimates`. The lookup can use a matching explicit provider
subdivision code (for example `DE-BE`); it does not infer administrative
jurisdiction from a name, coordinates, or time zone. Without this metadata the
estimate is labelled national only. Estimates outside the bundled horizon,
unavailable countries, warnings and invalid generator data are not emitted.

Regenerate with `python scripts/holiday-coverage/generate_rule_holiday_index.py`
from the pinned virtual environment, review the data diff and run the runtime
tests. The read-only Actions workflow checks the committed index and produces
a fresh rolling candidate artifact for review; it does not auto-promote it to
either site. The generated names/rules are attributed to
[python-holidays](https://github.com/vacanza/holidays) ([MIT notice](../public/licenses/python-holidays.txt)).
