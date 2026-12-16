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
