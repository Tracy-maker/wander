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
