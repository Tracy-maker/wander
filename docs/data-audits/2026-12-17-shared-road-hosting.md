# Shared Valhalla: online Hobby Preview pilot

A protected, separate staging deployment runs one Valhalla process for three
road footprints. It does not require a router per city. The existing WanderWhiz
Preview can select the protected backend by coordinates without changing the
UI or muxing transit into the road engine. Existing regional providers remain
first in the gateway. The new gateway branch integration is disabled unless
all gated Preview settings and the exact trusted origin are present.

## What was actually measured

At 06:53 UTC (17:53 Melbourne), authenticated staging health returned HTTP 200.
Its startup validation executed native routing and required nonempty road-network
geometry. The output was not stubbed, but it validates the protected backend,
not an end-to-end route through the existing WanderWhiz Preview.

| Footprint | Walk | Drive |
|---|---:|---:|
| Djibouti City area | 1,154 m / 819 s | 1,261 m / 113 s |
| Vaduz–Schaan area | 3,457 m / 2,441 s | 3,831 m / 279 s |
| Malé area | 1,312 m / 934 s | 1,642 m / 157 s |

One archive (159 tiles) is 16,373,760 B (6,786,356 B with local gzip level 1), from 14,284,121 B of hash-locked
Geofabrik/OSM sources. Hosted startup peak process RSS was 93,656 KiB
(about 91 MiB). Engine startup after imports, including six real routing
checks, was 733.3 ms; per-query native checks took 2.5–30.6 ms. These figures
exclude container image pull, scheduler/network overhead and real concurrent
load. Native tile LRU budget is 32 MiB, not total process memory. Deployment
build uses two threads. It calculates only requested road pairs at runtime,
coalesces identical concurrent work, does not retain server-side per-traveler
route history, and makes no third-party routing calls. No paid service, external
store, keep-alive polling or production changes were added.

## Coverage ceiling under this recipe

The three configured footprints are the first hosted, audited set, not three
complete countries or a general global route service. Disconnected islands and
cross-footprint journeys are not advertised. The offline [six-continent
rotation](2026-12-17-six-continent-road-rotation.md) is a separate result.
The pilot build deliberately stops over 18 MiB per compressed input,
32 MiB total inputs, or 96 MiB for the prepared graph. Those are operational
caps chosen for this pilot, not Vercel limits or an estimate of the largest
possible graph. No maximum number of cities can be inferred from a few
extracts: road density and overlapping boundary data determine tile and runtime
cost. A 938 MB compressed Australian extract and 90 GB compressed planet
extract both exceed this recipe's source budget long before a graph is built.

## Hosting choices

- **Existing [Vercel Hobby](https://vercel.com/docs/plans/hobby) /
  [container runtime](https://vercel.com/docs/functions/runtimes/container):
  selected for a bounded pilot.** Verified the actual team is on Hobby before
  provisioning. Same team with no new payment account. Package a reviewed
  uncompressed archive for memory mapping; the container layer is compressed
  in transit. Avoid runtime unzip/download, per-city services and persistent
  caches of travel records. On idle Vercel can scale to zero. Per-instance
  admission limits protect the engine, not the entire Hobby allowance; monitor
  Vercel's project/team metrics, do not upgrade or add external paid capacity.
- **Larger regional partitioning with the same gateway:** credible next step,
  once a wider contiguous graph is measured. Roll out by graph version and a
  small set of large regions, not one container per city. Deduplicate overlaps
  before building. Keep independent transit data and don't route across a
  partition boundary until both endpoints and the actual connecting network
  can be verified. An image can pin a warm graph and be rolled back atomically.
- **Remote, on-demand graph object storage:** potentially useful for many
  regions but adds cold read latency and manifest/cache coordination.
  [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/) can charge for
  storage and operations beyond included use; do not activate it without an
  enforceable zero-charge design. Valhalla runtime remote fetching remains
  disabled. Public demo endpoints are not app infrastructure.
- **[Render Free](https://render.com/docs/free):** no durable free disk and
  sleeps after 15 idle minutes. A bundled small image could work, but wake and
  quota behavior make it a worse first choice. No new account was created.
  **[Koyeb Free](https://www.koyeb.com/docs/reference/instances):** 512 MB,
  0.1 vCPU and 2 GB SSD on the free instance; image packaging is not
  the limiting factor there, as [account verification/payment requirements](https://www.koyeb.com/docs/faqs/pricing)
  and reduced compute budget make it a poor fit. Not used.

The owner approved only Preview-to-Preview access. The first container was
successfully built but used the legacy REST target `staging`. The fixed
WanderWhiz Preview correctly received Vercel's
`TRUSTED_SOURCES_ENVIRONMENT_MISMATCH` (403) from that deployment. Do not
relax the trust rule or use a shared bypass secret. Use a true non-production
Preview deployment (Vercel metadata `target:null`), bind its immutable
origin only on the unified branch, and verify real browser requests in each
mode. No change to production permission, alias, database or API keys is
part of this rollout.

The replacement container under the true Preview target reported six successful
native startup routes again, with the same results. The replacement measured
93,828 KiB peak RSS at startup, 734.1 ms native startup and 2.6–29.1 ms for
its fixed native queries. The unified branch binding now points to this
immutable candidate; browser acceptance remains the final release gate.

## 18 December capacity check: offline build vs. Preview deployment

| Guardrail | Owner | What it actually bounds |
|---|---|---|
| 128 MiB (134,217,728 B) per PBF | WanderWhiz | One compressed input to a reviewed Preview-image build; pinned size and SHA checks still apply. |
| 160 MiB (167,772,160 B) for all PBFs | WanderWhiz | Sum of compressed inputs to one such build, not an Australian country download cap. |
| 384 MiB (402,653,184 B) archive | WanderWhiz | Resulting uncompressed mmap tile tar, not the image size, upload size or process RSS. |
| 1,000,000,000 B parent extract planning bound | WanderWhiz | Separate offline planner policy; not a Vercel storage or transport limit. |

All four are project policies. The first three are enforced in
`stage_preview_graph.py` (the archive limit is checked after construction).
Do not raise the serving caps just to pass a national extract. The measured
Geofabrik Australia parent was 983,471,764 B (about 938 MiB): under the current
offline planning bound, nearly six times the 160 MiB serving-build input cap.
Crop and build from the parent **offline**, verify the smaller outputs, and
publish them independently from the application build.

Platform rules have different units and account/runtime scope. The
[Vercel platform limits](https://vercel.com/docs/limits) list a **100 MB Hobby
source upload** limit for CLI deployment and
[Functions limits](https://vercel.com/docs/functions/limitations) list a
**4.5 MB function request/response** limit. The
[large Functions rollout](https://vercel.com/changelog/vercel-functions-can-now-be-up-to-5-gb-in-package-size)
is an opt-in for eligible Node/Python Fluid builds, not a promise for the custom
container or the current project. Validate each concrete package and target
separately. A compressed transfer measurement is not proof that a build, image,
memory map or network startup is within its limits.

[Fresh local measurement](2026-12-18-melbourne-capacity.json): pinned Melbourne
PBF **90,962,504 B**, 20-tile archive **194,590,720 B** uncompressed and
**76,264,403 B** as gzip level 1. Three repeats under each tile cache setting
(32 and 128 MiB) completed the exact same full-day walk and drive, four real
street legs per mode including return to the stay. Peak process RSS was about
**140–141 MiB** and warm eight-leg matrix medians **75–80 ms** in these two
fresh local processes. These runs neither saturate the LRU nor establish a
hosting or concurrent-load ceiling. They support retaining the smaller cache
for the pilot, not claiming the larger setting is universally worse. The
archive is unchanged from the reviewed Melbourne offline build. The fixed
[public-stop fixture](../../scripts/global-coverage/melbourne-capacity-itinerary.json)
can be rerun with `profile_graph.py` using the graph's `valhalla.json`.
No hosted requests are made by this profiler.

Recommended order: offline source snapshot and spatial crops → versioned,
hash-verified regional packs → local immutable mount and bounded tile cache.
Cross-region acceptance requires one graph that contains the connecting roads;
overlapping envelopes alone do not imply a connected route. Host a selected
preview subset on the existing no-overage route environment, not within the
Vercel frontend bundle. Keep a previous graph and validate at least cold and
warm, both modes, under bounded concurrency, before adding another group.

For overflow options, [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)
allows individual release assets under 2 GiB; evaluate it as a low-frequency
immutable artifact distribution channel with ODbL attribution and content hashes,
not a graph-per-request storage layer or an availability guarantee. No assets
were uploaded. [Cloudflare R2](https://developers.cloudflare.com/r2/get-started/)
requires a subscription and [can bill beyond included use](https://developers.cloudflare.com/r2/pricing/);
do not activate it under the no-card/no-charge rule. A hosted
[openrouteservice](https://giscience.github.io/openrouteservice/hosted-api-restrictions)
API may be a bounded fallback after account quota, attribution and
provider-side no-overage enforcement are verified. Default off. Do not use
unapproved public demo endpoints, enable a paid tier, or count a candidate
storage/provider as route coverage.

### Adaptive split and real boundary check

Using the same Melbourne parent and a 40,000,000 B trial clip target, actual
clipping triggered a division at longitude 144.985°. Two native outputs used
32,328,709 B and 37,607,483 B of compressed input and produced 65,443,840 B and
78,745,600 B of mmap archives. A separately built overlapping corridor used
27,240,668 B of compressed input and produced a 53,309,440 B archive. The batch
took about 60 seconds locally. The shared native worker returned street geometry
on four cross-boundary mode cases inside that one corridor: CBD–Hawthorn
walk 5.010 km and drive 5.072 km; Richmond–Queen Victoria Market walk 4.842 km
and drive 5.952 km. This verifies a real local connector across the split,
not global tile stitching, the whole metro, or a hosted coverage gain.

A second local pack from the reviewed Western Australia Geofabrik parent
(117,186,201 B, replication 14 December) reduced the compressed clip to
38,406,677 B and produced a 101,130,240 B, 36-tile archive in 20.6 seconds.
The real worker returned Perth CBD–Bunbury driving 172.693 km / 6,136 s and
Perth CBD–Fremantle driving 17.893 km / 1,166 s and walking 17.941 km /
12,695 s. Perth–Bunbury walking returned no verified route and is not counted
as covered. The offline partition and corridor check used osmium 1.18.0,
libosmium 2.22.0 and Valhalla 3.9.3. The source limits remain in force.
