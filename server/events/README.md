# Events gateway

There is one public read-only entry point, `GET /api/events`. The existing site sends a validated city, ISO country, coordinates, IANA time zone and local date range. There are no provider URLs, keys or country-specific routes for users to choose.

- `index.mts` validates the request, runs the matched providers in parallel, combines and deduplicates their results, keeps a short cache, and reports failed sources or capped results. An empty feed means no listings from the checked sources, not that a city has no events.
- `regions.mts` maps countries to five server-side catalogues; unlisted places retain the default source.
- `providers.mts` contains the adapter registration table and existing adapters. A source can serve multiple regions. Add a provider once, explicitly define its geographic scope and allowed URL, validate and normalize its results, and provide tests for the venue's local dates, source attribution, partial failure and zero listings. Do not scrape closed sources or expand a licence beyond its documented use.
- The public directory in `src/utils/regionalEventCalendars.ts` is a separate list of click-through calendars. A link is not an ingested feed.

The fixed public catalogue is not a password store: there are no credentials in these files, and no new authentication wall for travelers. Optional credentials (currently `TICKETMASTER_API_KEY`) belong only in server runtime environment variables. For hosting, use Vercel sensitive server settings scoped to the correct environment. On a developer machine use the ignored `.env.server`; the versioned `.env.server.example` contains blank placeholders only. Never put real keys in Git, browser variables, URLs returned to the client, log output, or a text file "protected" with a shared password. Without a configured key, the optional adapter does not run. This migration does not provision, move or rotate credentials.

## Jakarta curated pilot

The Jakarta adapter is deliberately a small, manually checked snapshot of event facts, verified 14 December 2026. It is not an import of Enjoy Jakarta pages or a scheduled feed. The Ancol market and Melawai dates are sourced from the [Jakarta government's Christmas programme](https://www.jakarta.go.id/natal/kegiatan/); the race is listed in the [official 5 Centuries event portal](https://5centuries.jakarta.go.id/events/isekai-run-vol4). No images, organiser descriptions, hours or price assumptions are used. The citywide Festive Wonders campaign is not a scheduled venue session and does not mark every day. The gateway identifies the snapshot and partial local scope; London, Bali and other destinations retain their existing behaviour. Outside the recorded date intervals no snapshot provider runs. A durable calendar should add documented, reusable official sources to the same registry rather than clipping data from page markup.

### Temporary provider outages

The shared Agenda service keeps the last complete, nonempty batch per provider
and exact calendar search (city, country, timezone, area and date range). If
one upstream fails, the service can keep only that provider's previously checked
listings with current results from healthy providers; current duplicates win.
The response marks coverage incomplete, lists cached providers separately, and
retains the oldest contributing check time. A complete empty result clears that
provider's older listings. Partial or capped responses cannot reset snapshot
freshness; snapshots are process-local, bounded and valid for at most ten minutes.
Missing provider evidence is not proof that the city has no events.

## Reviewed local Agenda feeds

WW-052 adds one data-driven offline adapter for local organisers, initially
[Rennes](https://openagenda.com/fr/cet-hiver-a-rennes/events/14941169_foire-dhiver-fete-foraine),
[Pacé](https://openagenda.com/fr/villedepace/events/34348090_un-hiver-a-pace-2026)
[Lanester](https://openagenda.com/fr/rennesuniv/events/47928631_salon-infosup-lanester) and
[Geneva](https://openagenda.com/fr/ville-de-geneve/events/24467932_le-verre-au-dela-de-la-matiere-les-collections-du-cirva-6723119)
(January 3 visit also listed in the [municipal Agenda](https://www.geneve-communes.ch/agenda?page=10)).
The organisers publish these records on OpenAgenda under
[Licence Ouverte 2.0](https://www.data.gouv.fr/pages/legal/licences/etalab-2.0/).
Only the titles, venues, dates, verified admission type, source update date,
and source links are retained. This is not a copy of descriptions or images.
The selected rows were checked against the first-party event pages on
2026-12-16. The cross-agenda mirror was not used: two sampled IDs were absent
there, and the remaining mirror row had a different update date.

To extend or renew, check the originating agenda, venue, local dates, status
and rights for each row; include explicit `listedDates` when there are gaps.
Update `data/reviewed-local-agendas.json` and its review/expiry dates, then run
the test. There are no runtime provider requests, keys, or paid dependencies
for this adapter. Country, time zone, town name, proximity and dates must
match, and the snapshot expires rather than purporting to be a continuous
feed. Other providers are unchanged.

Evidence categories: four additional configured towns for matching dates;
four nonempty gateway results from the dated snapshot; four first-party
records reviewed, not an estimate of global accuracy. Runtime upstream
request success is not applicable (offline); a staged snapshot is not a live
connector or evidence of complete local coverage.

### DATAtourisme compiled snapshot

The France tourism adapter reads a bounded, expiring snapshot from the
[DATAtourisme open export](https://www.data.gouv.fr/datasets/donnees-touristiques-de-la-base-datatourisme),
[Licence Ouverte 2.0](https://data.cquest.org/datatourisme/Licence-Ouverte-v2.0.pdf).
Download the published rich `evenements.json.gz` separately from the source
page (HTTPS) and run:

```sh
python scripts/events/stage-datatourisme.py /path/to/evenements.json.gz --checked-on YYYY-MM-DD --out server/events/data/france-tourism-events.json
```

Do not use the simplified dated CSV until its source has date and location
fields again. The 16 December 2026 CSV returned 60,830 rows with all date and
coordinate values blank; the 60,830-row rich JSON-LD export retained them.
The importer accepts selected, dated one-day events on mainland France with
an explicit occurrence, French municipality reference, address, coordinates,
attributed publisher, and recent source review. It skips known cancelled or
postponed activity, avoids guessing recurrence, access and pricing, checks
spatial proximity at runtime, and does not retain personal contacts, images
or descriptions. The visible link can be the credited tourism office (not
necessarily a ticket link). The snapshot is not a live cancellation feed and
expires in 30 days. Rebuild when needed and review the resulting changes; no
runtime key, calls, or off-platform spend are added.

Sample independent spot check:
[Destination Nancy lists Rod Barthet & Guests on 22 January 2027](https://www.destination-nancy.com/tourisme/quoi-faire-a-nancy/agenda-et-grands-evenements/page/13/).

### Taiwan Ministry of Culture snapshot

A bounded batch from the Ministry of Culture's free
[Arts and Culture Events JSON](https://data.gov.tw/en/datasets/6478)
(Open Government Data License, version 1.0). Download the JSON linked there
offline, and run:

```sh
python scripts/events/stage-taiwan-culture.py /path/to/taiwan-events.json --checked-on YYYY-MM-DD --out server/events/data/taiwan-culture-events.json
```

Only explicit future same-day physical sessions, valid coordinates, matching
city/county keys and known cultural categories are retained; duplicates,
online-only/ambiguous dates and indicated cancellations are discarded.
No price, photos or descriptions are propagated. This first export contains
25 listings in Taipei, Taichung and Kaohsiung, not a comprehensive regional
calendar. It reuses the France snapshot's runtime adapter, expires after
30 days, and adds no live API request. Keep the existing live providers and
report their connection status separately.

### Municipal open-data snapshots

Madrid's [city export](https://datos.madrid.es/dataset/300107-0-agenda-actividades-eventos) is reused under the [municipal reuse terms](https://datos.madrid.es/pages/condiciones-generales-ayuntamiento-de-madrid). Data owner: Ayuntamiento de Madrid. The saved JSON records when it was checked separately from the author's event dates; the raw JSON-LD export has no last-modified date field, so the source update date comes from its catalogue entry. The adapter uses a small subset of factual records, not descriptions, photographs, contact information, prices or branding. It skips recurring/multi-day and unclear/cancelled entries instead of inferring sessions.

To refresh, obtain the public municipal JSON (no key) and run `python scripts/events/stage-municipal-events.py LOCAL_JSON server/events/data/madrid-municipal-events.json --checked YYYY-MM-DD --source-updated YYYY-MM-DD`. Review the diff and reject unexpectedly stale, empty, or partial upstream data before committing. The snapshot expires after 14 civil days; an expired snapshot does not create or renew automatic provider coverage. The offline runtime registry shares spatial, destination, timezone, and date matching with the existing data Gateway. Visitor calendars and open-data attributions stay separate from returned events.

Málaga's public 2026 CSV was inspected separately and had no current records on 2026-12-17; it was not registered. The linked Andalusia calendar is a visitor fallback, not an Events source.

The municipal intake accepts reviewed JSON-LD or UTF-8 CSV schema profiles. A CSV profile declares its delimiter, exact field mapping, responsible publisher and reuse terms, municipality, coordinate bounds, category map and allowlisted official event URL. All profiles use the same dated, geocoded, single-day validation; recurrence, exclusions, invalid geographic matches and unsupported URLs are rejected. A second synthetic municipality exercises the CSV contract in `python -m unittest discover -s scripts/events -p test_municipal_events.py`; it is not registered as a provider or included in coverage totals. Failed staging leaves the current snapshot intact.

The existing data audit reports checked-in JSON snapshot freshness before the earlier of the source review expiry and the last available event. Within nine days it emits a workflow warning; invalid metadata fails the audit without touching the app. It annotates the existing PR audit and, only once present on the default branch, the existing scheduled audit. It makes no provider calls, issues no automatic refresh or deployment, and does not report live coverage. One-off, hand-reviewed events in source modules remain intentionally outside this import audit. Preview can be checked directly with `python scripts/events/snapshot_freshness.py --as-of YYYY-MM-DD --output /tmp/event-snapshot-freshness.json`.

For a repeatable refresh, run `python -B scripts/events/refresh_municipal_candidate.py --list` to discover reviewed source profiles. Then use `--catalogue madrid --checked YYYY-MM-DD --metadata-html SAVED_CATALOGUE_PAGE --export SAVED_EXPORT --output-dir NEW_REVIEW_DIR` for a fully offline pass. Alternatively replace the two saved inputs with `--fetch-public` to read only the two pinned, no-key public publisher URLs (no redirects, retry loop, or browser/runtime requests). The command compares the publisher's own update date to the accepted snapshot, validates the export, and creates an atomic review directory containing a report and, only for a new date, a candidate. Review source attribution, listing changes and any large-drop warning before copying that candidate into the tracked snapshot on the Preview branch. The command never edits, pushes or deploys tracked events, or extends the expiry when the published date did not advance.

Brisbane City Council's CC BY 4.0 Open Data catalogue is also a reviewed acquisition profile (`--catalogue brisbane`); saved JSON catalogue metadata can be passed with the existing `--metadata-html` flag, and the export is UTF-8 CSV. The review checks the dataset ID, publisher, licence, publication timing and record count against the official CSV export. The Brisbane snapshot is a three-civil-day fallback only when all live council queries fail. Partial or valid empty live pages are never replaced, and the fallback remains marked limited, with no prices, schedules spanning multiple dates, descriptions or images inferred.

The NYC Department of Parks & Recreation's published Upcoming 14 Days export is a second-continent municipal source. Run the same candidate command with `--catalogue nyc-parks`. It reads the publisher’s data-update timestamp and exact dataset ID, caps the CSV, and imports only same-day, venue-backed official listing facts with publisher coordinates. The snapshot expires four civil days after review and is always marked limited to NYC Parks, not all local events. It excludes incomplete, cancelled and multi-day records and does not republish contact details, descriptions or imagery. See the [source dataset](https://data.cityofnewyork.us/d/w3wp-dpdi) and [NYC Open Data reuse policy](https://www.nyc.gov/opendata/get-started/FAQs).

### Configuration-only municipal onboarding

`source-registry.json` is a review-approved list, separate from untrusted
publisher data and visitor input. A row declares geography, administrative
scope, timezone, bounded publisher URLs, provenance/terms, status/date/field
mapping, retrieval and freshness budget, and the approved output snapshot.
JSON/JSON-LD, mapped CSV, and explicit-field XML/RSS/iCalendar intake share
the municipal publication checks. Do not infer repeated dates, prices or
sessions when a source does not prove them. Keyed/non-free suppliers must use
their existing separately reviewed gateway controls, not this keyless lane.

1. Record unverified leads in `scripts/events/discovery-leads.json`. The
   same CI produces a six-region review artifact without crawling or fetching
   from leads. An official web calendar alone is not an ingested source.
2. Review identity, source-specific licence, HTTPS endpoints, expected schema,
   review window, coordinates/date semantics, and a bounded export before
   adding a source-registry row. The scheduled candidate workflow enumerates
   approved IDs rather than a city list. Each run attempts metadata and at most
   one bounded export per source, never follows redirects and never commits.
3. Review the staged-diff artifact, explicitly accept a snapshot in `data/`,
   and regenerate static bindings with
   `python -B scripts/events/compile_source_registry.py`. The PR audit fails
   when committed bindings disagree with the reviewed configuration. A profile
   without an accepted snapshot cannot surface visitor results.
4. Verify ranges through the shared Events gateway, including publisher-local
   time, known conflicting state/province, invalid coordinates, and expiry.
   Geographic mode matches exact country/timezone plus the reviewed coordinate
   box and venue proximity rather than a city slug. Existing locality-only feeds
   and outage-only policy remain explicitly scoped. No paid service or live
   visitor request is enabled by the reviewed-snapshot lane.

Madrid, Brisbane, and NYC Parks now use the shared configuration. Existing
non-municipal adapters are preserved. The discovery queue covers six regions for
research, not six regions of verified live data. In a deployed build, scheduled
GitHub refresh becomes active only after an authorized default-branch update;
this Preview rollout does not alter that branch or publish candidates.

### Ticketmaster free admission

A retained key alone no longer activates the optional provider. Verify the
account's hard free limit, exclusive app use, existing supplier/Redis capacity
and current deployment roles; set `TICKETMASTER_QUOTA_EXCLUSIVE_FREE_CONFIRMED`,
`TICKETMASTER_VERIFIED_FREE_DAILY_REQUESTS` (at most 5000 per rolling 25 hours)
and `TICKETMASTER_VERIFIED_REDIS_DAILY_COMMAND_BUDGET` (18 to 1000, only from
verified remaining shared capacity), and a stable account slug `TICKETMASTER_QUOTA_ACCOUNT`, only with release-owner
authorization. Reuse the existing Upstash credentials server-side and the
separate `{wanderwhiz:ticketmaster:<slug>}:state:v1` and `requests:v1` keys.
A verified empty ledger must be manually provisioned with `approval=exclusive-free-v1`,
`ceiling=min(floor(verifiedDailyLimit*0.95),floor(redisCommandBudget/18))`, `last_ms=0`, `usage_count=0` and no
request history **only after a known unused prior 25 hours**. Do not reset,
reinitialize, or switch slugs to bypass usage. Keep both keys non-evicting, no TTL.
The one atomic admission debits before dispatch, allows one request per second
(account-wide), blocks if state is missing or mismatched and never retries an
ambiguous debit. A local admission ceiling or explicit vendor quota response
can report quota limitation; transient failures do not masquerade as exhaustion.
Upstash counts EVAL and every internal Redis command; an accepted call costs at
most nine commands. The local accepted request ceiling uses at most half of the
separately allocated command budget (maximum 1000 commands/day, 55 admissions
per 25h); the other half is a denial/monitoring buffer, not a hard denial cap.
Repeated denied admission attempts still consume commands. Before any activation
verify upstream anonymous abuse controls, free Redis capacity and monitoring;
leave the adapter disabled if denial-volume cost cannot be safely bounded.
Other providers and holidays are independent. The optional provider remains
off until entitlement and provisioning are verified; no live test or new
subscription was performed for this hardening.
