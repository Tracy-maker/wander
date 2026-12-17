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
