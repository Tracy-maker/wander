# Independent regional batch (2026-12-17)

Reviewed [Geofabrik](https://download.geofabrik.de/) ODbL source extracts dated
2026-12-16, replication time 21:21:18 UTC. Adding the five footprints is a lock,
fixture and catalog change, not five policy or routing implementations. The
generic import accepts both Geofabrik's older flat URL and its canonical
nested URL with matching folder/file name. The gateway now exposes freshly
registered packs only when an approved exact target is configured. The two
previous packs remain independently deployable; the rollback compatibility
image is never treated as a source for the five new footprints.

| Full-day native sample | Walking | Driving |
|---|---:|---:|
| Port Louis, Mauritius | 3,908 m / 2,850 s | 8,111 m / 808 s |
| Douglas, Isle of Man | 2,842 m / 2,032 s | 4,076 m / 419 s |
| Ciudad de Panamá, Panama | 1,425 m / 1,023 s | 2,616 m / 323 s |
| Montevideo, Uruguay | 1,897 m / 1,357 s | 3,404 m / 436 s |
| Nouméa, New Caledonia | 2,674 m / 1,975 s | 4,562 m / 495 s |

All locally measured results cover four ordered road legs, including returning to
the mapped stay. Coordinates are sourced from named OSM nodes in the locked
extract. These are selected cases: 10/10 native full-day mode checks, 40/40 legs,
not independent route accuracy, a globally representative rate, or transit proof.
The regional archive uses 123,938,881 input bytes of a 167,772,160-byte guardrail,
150,046,720 archive bytes, 708 tiles, and roughly 18 seconds of local tile building
on two build threads. Native process peak at local startup: 98,316 KiB; startup
with its selected native checks: 362.4 ms. No claim about remote cold-start
latency or a true platform-wide limit. The reproducible global audit cohort
remains 12 fixed, 20 rotating and 8 edge city-mode cases across six continents;
its separate actual online denominator is not filled by these local checks.
Five optional anchors were added to allow their inclusion in subsequent rotations.

Also promoted the public [NYC Parks event source](https://data.cityofnewyork.us/Recreation/NYC-Parks-Events/w3wp-dpdi/about_data)
to the same review-only candidate process as Madrid and Brisbane. Its Dec 16
publisher export (New York local date) yielded 139 exact-day geocoded listings
from 482 rows, across 14 dates; review expires Dec 20 inclusive, regardless of
the furthest listing. No extra per-visitor API, no coverage claim for Africa,
Asia or South America from this North American addition. A source feed, sample
results, and data completeness are separately tracked.
