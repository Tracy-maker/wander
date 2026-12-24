# Transit discovery and shared graph preparation

This is an offline build-time pipeline, not a public transit router: no external
per-route API, no user coordinates sent to a feed service, and no newly hosted
coverage. Archive licensing stays independent of the CC0 Mobility Database
metadata. An imported metadata row is never allowed to trigger a download.

1. Download the [Mobility Database V2 CSV](https://files.mobilitydatabase.org/feeds_v2.csv)
   to a temporary build directory, then run `gtfs_catalog.py discover feeds_v2.csv
   --origin=LAT,LON --destination=LAT,LON` to get at most eight nearby official-first
   candidates, smallest official service box first. Use optional `--country FI` for same-country discovery when appropriate. Bounding boxes are only filters, not proof of a boardable journey.
2. Review the actual operator URL, license and attribution before adding the feed
   to `gtfs-reviewed.json`. Run `gtfs_catalog.py refresh gtfs-reviewed.json CACHE
   --feed ID` in a bounded build job. A download or verification error preserves
   the previous good index. Set a storage budget and prune obsolete versions
   outside active builds; do not commit archives. A local archive is explicitly
   labeled `reviewed_local_snapshot` and does not establish upstream freshness.
3. Run `gtfs_catalog.py match CACHE --origin=LAT,LON --destination=LAT,LON --date YYYY-MM-DD`
   to reject stale snapshots and dates when the timetables show no active service.
   Run `stage` with the same arguments and `--target GRAPH_INPUT` to reuse the
   existing OTP preparation code and stage narrowed static feeds in a single build.
   It does not create or activate a graph. A shared runtime must probe actual
   scheduled route geometry, bound work, enforce attribution and keep old working
   graphs until replacements pass verification.

Current physical input limits are 33 MB compressed, 250 MB expanded, 128 members
and at most eight matching feeds per requested build, not a fixed city count.
Metadata and stored archives are not a substitute for GTFS-RT, operator disruptions,
line service, station accessibility or actual route availability. For larger feeds,
evaluate a separate budgeted offline build or permitted narrower operator extracts;
never fetch/build on request. Antimeridian and cross-feed journeys whose endpoints
aren't inside a common reviewed feed remain conservatively unmatched by this prototype.

Sources: [MobilityData V2 catalog schema](https://github.com/MobilityData/mobility-feed-api/blob/main/docs/SpreadsheetSchemaV2.md),
[HSL Open Data](https://www.hsl.fi/en/opendata), and
[Transperth Spatial Data Access and License](https://www.transperth.wa.gov.au/About/Spatial-Data-Access).

## Australian feed acceptance (17 December 2026)

These are **static scheduled data**, not real-time arrivals or hosted route
coverage. Five official HTTPS archives from four jurisdictions refreshed,
passed date/license/ZIP validation, matched both sample coordinates, and
staged through the existing shared OTP preparer for 17 December 2026:

| Jurisdiction | Sample | ZIP bytes | Staged trips | Source |
| --- | --- | ---: | ---: | --- |
| NT | Darwin | 1,360,948 | 756 | [NT Government](https://dli.nt.gov.au/data/bus-timetable-data-and-geographic-information) |
| NT | Alice Springs | 29,618 | 43 | [NT Government](https://dli.nt.gov.au/data/bus-timetable-data-and-geographic-information) |
| QLD | Cairns | 865,495 | 710 | [Translink / Queensland Government](https://www.data.qld.gov.au/dataset/general-transit-feed-specification-gtfs-translink/resource/9850f8e5-f572-4de7-97c5-84d45526f9bd) |
| SA | Adelaide | 17,899,061 | 9,268 | [Adelaide Metro](https://www.adelaidemetro.com.au/developer-info), [dataset licence](https://researchdata.edu.au/adelaide-metro-general-transit-feed/1952588) |
| TAS | Hobart | 21,017,630 | 1,619 | [Transport Tasmania](https://www.transport.tas.gov.au/public_transport/gtfs-data) |

The Adelaide window included bus, rail and tram schedule records; the Hobart
window included 15 scheduled ferry trips. Staging prepares input; it does not
validate that a planned journey exists, prove whole-state coverage, or add
providers to Preview. The row count is neither an accuracy percentage nor the
number of rides served to users. Alice Springs required normalizing a leading
blank CSV line; the common preparer handles this independently of provider.

Open rollout gates: retain existing Transperth and Melbourne providers.
[South East Queensland](https://www.data.qld.gov.au/dataset/general-transit-feed-specification-gtfs-translink/resource/e43b6b9f-fc2b-4630-a7c9-86dd5483552b)
covers Brisbane and the Gold Coast in its published scope; the latest observed official snapshot measured 53,462,674 compressed
and 404,195,371 expanded bytes across nine files, beyond the 33,000,000
compressed and 250,000,000 expanded limits. Treat it as discovered, not a safely staged feed. [NSW](https://opendata.transport.nsw.gov.au/dataset/timetables-complete-gtfs),
[ACT](https://www.transport.act.gov.au/contact-us/information-for-developers)
and [Victoria](https://discover.data.vic.gov.au/dataset/gtfs-schedule) require
separately reviewed credentialed inputs; Victoria also has a mode-separated
ZIP bundle. Do not use deprecated, unofficial or stale downloads to fill gaps.

Dated scheduled journey proof, isolated (not hosted): Darwin bus 4 09:05–09:24
and Alice Springs AS101 08:45–08:51 used one OTP instance with different source
feeds; Hobart F2 ferry 09:00–09:15 used the Tasmania extract. All three returned
operator geometry and no realtime claim. Before hosting a multi-feed graph,
preserve its full `feed-id:trip-id` shape-proof namespace instead of comparing
unqualified IDs across archives. See the
[Australia acceptance evidence](data-audits/2026-12-17-australia-route-acceptance.json).

### Tokyo: reviewed sources, not yet active

[Keio and Kanto discovery evidence](../scripts/global-coverage/gtfs-discovery-tokyo.json) is deliberately not in the automatic download registry. The public catalogue's nominal date window is not proof of service on that date. New sources should be legally reusable without registration, an API key or a payment card. ODPT enrolment for the restricted Tokyo sources was not submitted and is not a condition of the unified Preview. Treat the official external planners as fallback links, not verified in-app coverage. The open Toei December 17 feed cannot prove this December 16 Suginami itinerary.

## Stage A: offline transit lifecycle review (25 December 2026)

`gtfs_catalog.py lifecycle` is a read-only metadata audit, not feed refresh,
route verification, graph construction or deployment. Its sole input is the
small versioned [`gtfs-lifecycle.json`](../scripts/global-coverage/gtfs-lifecycle.json)
registry (plus an explicit audit clock for reproducibility). The registry
corresponds to the three currently configured regional transit engine build
profiles; it does **not** add them to the existing reviewed download registry.
The latter retains its license, byte, ZIP, 45-day inspection, and 7-day matching
guards unchanged. Tokyo's configured Toei inputs and Melbourne's configured
Victoria mode-separated source are not automatically approved for download by
this record. Neither a source URL nor a source's nominal window establishes
that a current graph contains it.

```sh
python3 -B scripts/global-coverage/gtfs_catalog.py lifecycle \
  scripts/global-coverage/gtfs-lifecycle.json --as-of 2026-12-24T16:27:00Z
python3 -B scripts/global-coverage/gtfs_catalog.py lifecycle \
  scripts/global-coverage/gtfs-lifecycle.json --format markdown
python3 -B -m unittest discover -s scripts/global-coverage -p 'test_gtfs*.py'
```

The point-in-time deployment observations were independently read on 24 Dec UTC
(the audit is 25 Dec AEDT). READY timestamps have only minute precision: Tokyo
and Melbourne 15 Dec 05:11 UTC; Perth 15 Dec 10:06 UTC. They do not prove when a
ZIP was fetched or when the graph was built. The actual original GTFS archive
hashes/calendar dates and actual loaded graph dates/hashes were not accessible.
All actual source and graph windows therefore remain **unknown**. The existing
8/10-day graph configuration suggests at most 15–22 Dec (Melbourne) and
15–24 Dec (Perth) if prepared on the READY local day; both are already past the
expected clip as of the audit. An older cached build could be earlier. Tokyo
has no fixed clip in its configured Dockerfile. Its single live transit check
returned unavailable after the cold bridge timed out before OTP listening;
this observation does not establish data expiry. The two other single live
checks returned no verified route, not a claim that transit service did not run.
None of these stored witnesses are re-executed by this audit.

The report keeps these independent states:

- **Configured source:** the provider URL, authority/licence-review reference,
  and existing build file. Source eligibility is not inferred from these.
- **Metadata check:** prior/current *recorded* HTTP status and validators, if
  provided. Unknown/changed/unchanged/stale/unavailable are distinct. HEAD
  refusal does not prove GET is broken. The planned method is HEAD only;
  available validators can suggest a future conditional request. The report
  never executes any request or falls back to downloading a ZIP. HTTP metadata
  does not prove successful download, original service days, or a valid graph.
- **Actual downloaded source evidence** (`snapshot`): a verified archive's
  SHA-256, timezone, `checkedAt`, inspected exact `serviceDates`, provenance
  (`official_https` or `reviewed_local_snapshot` as in the existing catalogue),
  and a versioned local `proofRef`. Keep unknown if the evidence is missing.
  The last inspected date is a service-evidence horizon, **not** proof of a
  publisher's absolute expiry (the existing inspector is capped at 45 days).
  A local snapshot cannot establish current publisher freshness. For Victoria's
  nested bundle, preserve each component's original feed_info, actual days and
  digest before claiming verified source evidence; do not broaden ZIP limits.
- **Actual graph evidence** (`graphSnapshot`): verified artifact SHA-256,
  feed capture `checkedAt`, exact `serviceDates`, `builtAt`, and actual local
  `clipPreparedOn` when clipped; source digests by feed ID and a versioned
  proof reference. A graph window is separate from publisher dates. A changed
  source does not retroactively invalidate an otherwise still-valid old graph;
  no script replaces it. If graph evidence is incomplete or contradicts its
  configured clip, do not claim verification. No verified artifact is seeded
  solely from a READY date, health endpoint, previous route or nominal catalogue.
- **Date review:** use the provider's IANA local day; report within observed
  window, future/expired window, age expiration and an inclusive three-day
  early warning. An observed day-list can have gaps; being in a date range
  never establishes that a particular schedule or journey is available.
  Graph age limit follows the existing 14-day runtime freshness policy;
  source metadata matching follows the existing 7-day catalogue guard.
- **Engine readiness / route availability:** retain only explicitly dated
  observations. The report does not probe an engine or promote past evidence
  to current availability. No runtime mode, user data, route authorization,
  free-provider quota, route fallback, or graph is changed.

The existing Holiday coverage workflow has a small independent
`transit-lifecycle-plan` job on its existing daily trigger. To exercise only
that job manually, select the `transit_metadata_only` input; it excludes the
other existing jobs. The Transit job uses the standard runner, read-only
checkout, preinstalled Python stdlib, scoped fixture tests, two-minute
ceiling, and Job Summary only. It installs no dependencies, downloads no
feed or graph, uploads no artifact, introduces no secret, and cannot deploy.
Existing holiday/event jobs retain their existing triggers and behavior when
this input is false. This local candidate has not executed in GitHub Actions.
Compare the report's `attentionFingerprint` with the previous saved report to
identify state changes without treating timestamp/days-remaining changes as
new alarms. Stage A does not send notifications or persist prior workflow state.

Stage B remains separately gated: review publisher terms and actual source
metadata, inspect verified dates and digests, measure build/hosting capacity,
retain a healthy old graph and verify a candidate before a separately approved
deployment. No scheduled download, graph build, broad live route sampling,
prewarming or automatic activation is part of Stage A.
