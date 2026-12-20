# What If regression baseline

Before the My Trip workspace change: main commit `47a441dec15d382ec2380bd5b59d336269e52435`, original domain `wander-liard.vercel.app`. No capability may be removed just to fit the new UI.

## Coverage snapshot

- Offline holiday inventory, 249 ISO countries/territories × 2 years: 59 configured country-years, 435 missing a source, 4 unknown. Configured is not complete or independently verified.
- Offline events source inventory: 126 sample cities in 37 countries/territories, 103 global-fallback-only, 23 with another provider planned, 52 with a link-only gap candidate. This is not a live event-count report.
- Country-level transit inventory: 249 unknown entries. Separately, the production regional route manifest listed Tokyo, Melbourne and Perth for walk/car/transit. A region/mode entry does not guarantee an available route, schedule, or operator for a given date.
- Keep city identity/country/timezone, destination filtering, geodata and source/validation policies. Compare the same input data, period and region before attributing a third-party change to the app.

Reproduce the offline snapshot without network calls (Node and Python from the repository):

```sh
BASELINE_DIR=$(mktemp -d)
node scripts/holiday-coverage/export-baseline.mjs 2026 2027 > "$BASELINE_DIR/holidays.json"
node scripts/audit-event-source-coverage.mts --start 2026-12-16 --format json > "$BASELINE_DIR/events.json"
PYTHONDONTWRITEBYTECODE=1 python scripts/holiday-coverage/country_inventory.py \
  --as-of 2026-12-15 --years 2026 2027 \
  --baseline "$BASELINE_DIR/holidays.json" --events "$BASELINE_DIR/events.json" \
  --routing scripts/holiday-coverage/route-capability-evidence.json \
  --output "$BASELINE_DIR/inventory.json"
(cd "$BASELINE_DIR" && sha256sum holidays.json events.json inventory.json)
```

Stable baseline digests:

```text
7e79f4571db1d773d7f67069997be8f3603f4a9b4003c6f72cc929304e25a580  holidays.json
ad17fe815a672eca66d0ac638b5828b0e752a5babe90bb0065987711f3b67223  events.json
f5d3ed3cf3ed4b0f4166ea8115dc412b2badad661af6d60c4b07f588ccd6568a  inventory.json
```

## Release gate

- Preserve OpenStreetMap street graphs, GTFS timetable provenance, OpenTripPlanner and Python processing. An unchanged city list is not enough: verify route coverage selection, walk/drive/transit, barriers, geometry, estimated times, missing operators, stale dates, and typed failures. Never substitute an air-line distance for a routed distance.
- What If should consume current service evidence, including verified holiday/event and opening-day evidence, current or hypothetical weather (label separately), and a single FX snapshot. If walking is reduced, check **all** relevant walk legs including walking to and between transit stops. Unknown portions must block a definitive lower-total claim.
- Regression sessions must cover the original manual and Pip trip entries, existing deep links, map and day selection, favourites, multiple trip IDs, expense isolation, historical reports, sync/export, offline and provider failure. Use synthetic accounts and records. A design preview does not enable writes from What If.
- Stable CI workflow [49628583006](https://github.com/Tracy-maker/wander/actions/runs/49628583006) logged 404 unit/server, 399 main browser, and 2 cross-browser location tests passed plus the separate Firestore rules job. Initial bundle 258 KiB gzip against a 280 KiB limit in that workflow; styles 50 KiB against 60 KiB. Compare the same build and settings; check API calls when opening each workspace section and record any justified performance change.
- Fix any regression before merge/production. Preserve the existing domain and stable deployment; no new paid provider or server.
