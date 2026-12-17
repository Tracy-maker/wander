# Shared road Preview: regional expansion and Tokyo full-day test

The routing service still has **one engine and one Preview-only data build**
for multiple countries. The route gateway reads footprints from the source
registry and matches both coordinates. New region imports require reviewed
data, provenance and a hash, plus checks, not custom city logic. Index
bounding boxes can contain gaps; actual graph matches are required. A source
entry, venue pin, or official transit link is not evidence of success.

## Hosted proof before rollout

The isolated Preview candidate combined the existing three pilot packs and
an **87,399,745-byte**, [immutable ODbL Tokyo 23-ward extract](https://huggingface.co/datasets/yuiseki/osm-tokyo23-src-2026-08)
dated 2026-08-31. It does not claim all of greater Tokyo, Kantō, or airport
coverage. It uses the same political-area data-adapter and coordinate flow
as other packs; the downloadable source is verified with SHA-256 at build.
The underlying road source is [OpenStreetMap](https://www.openstreetmap.org/copyright);
this is not live traffic or turn-by-turn safety advice.

The four-region container returned eight verified point-pair results
(two modes × four controls) and a second, complete downtown Tokyo day:
hotel → Shinjuku Gyoen gate → restaurant → Meiji Jingu entrance → hotel.
All four legs had real road geometry in each mode:

| Mode | Legs | Network distance | Estimated travel time |
|---|---:|---:|---:|
| Walk | 4/4 | 7,682 m | 5,499 s |
| Drive | 4/4 | 9,155 m | 1,098 s |

This is real hosted engine evidence, separate from the user-facing test on
the unified Preview. The archive is **135,802,880 bytes**, roughly 130 MiB.
Hosted startup measured **111,792 KiB** process high-water RSS (about 109 MiB)
and 884 ms after native module imports, including the public route checks.
Those figures exclude deploy queue, cold image pull, client/network latency
and load. Tiles are demand-paged from the archive with a bounded 32 MiB
native cache. There is no external tile download during a user request.

## Expansion and limits

The new build's explicit ceilings are 128 MiB for one reviewed input,
160 MiB for all compressed inputs, and 384 MiB for the resulting archive.
These are guardrails, not the host's maximum or a city-count forecast.
Geofabrik's current [Kantō](https://download.geofabrik.de/asia/japan/kanto.html)
and [Kansai](https://download.geofabrik.de/asia/japan/kansai.html) inputs
were approximately **531 MB** and **358 MB** raw PBF respectively, beyond
the pilot acquisition cap. BBBike bulk snapshots for
[Sydney](https://download.bbbike.org/osm/bbbike/Sydney/) and
[Melbourne](https://download.bbbike.org/osm/bbbike/Melbourne/) were about
59 MB and 91 MB, before building. These are download measurements,
not app availability. Assess candidate extent and coverage first, then
pack grouped adjacent regions from a deduplicated snapshot. An island or
boundary crossing requires an actual supported graph connection.
For further scale, store versioned regional graph bundles and resolve
by a spatial index; retain native memory-mapped archives, lazy page loading,
a bounded tile cache, and current low-concurrency protection. Remote graph
storage or a fallback service requires a verified hard stop with no billing
overage. Do not use demo routers or activate paid storage.

The rotating six-continent audit now generates exact ordered route requests
and separately records full-day success, partial service, untested cases,
country-sample coverage and event availability/accuracy. No online rates
are inferred from generated plans or mocks. **95% is a future acceptance
threshold; these pilot checks are not a population estimate.** Public
transport remains independent with verified official passenger links where
on-site schedule routing is unavailable.

This is a Preview-only change. Existing route providers and UI stay intact.

## Browser integration regression

The first real browser five-stop check completed driving, but walking lost one
leg to the shared worker's documented 503 backpressure. A bounded footprint
had been treated as a multi-worker service. The gateway now exposes the
worker's one-leg concurrency in the existing manifest and Map honours it.
This applies to every bounded shared-road footprint without city-specific code,
while existing independent regional and public-transport behavior stays intact.
