# Resource cleanup baseline and evidence · 2026-12-20

Scope: existing `quality/unified-remediation` Preview only. Baseline commit
`795c80593d7b0b76a16ec0c4ecefc15f3be8bf9d`. No Main changes, production
promotion, database changes, paid integrations, or live routing charges.

## Changes made

- Removed the unreferenced old Weather loading component, old Navbar export
  wrapper, and legacy AuthContext. Current Sync/Auth, Firebase rules and
  account flows were not changed. Removed unused imports/values and 111
  obsolete selectors from retired authentication, Events, footer and other
  markup. The current JSX/class generators, dynamic imports and test selectors
  were checked; the tracked files are recoverable from Git.
- Replaced a 3,826,846-byte Quick Start PNG atlas with only the three actually
  shown, separately requested 768×512 lossless WebP scenes: Weather 617,896 B,
  Agenda 686,014 B and My Trip 699,236 B. All decoded source pixels match their
  respective original quadrants. The obsolete fourth scene and two orphaned
  PNG logos are no longer delivered. Pip, character sprites, drawing style and
  original backgrounds for other scenes are unchanged. Compared the panels
  at 320, 390, 768 and 1280px; geometry was unchanged, with minor browser
  resampling differences in some renders, not a new illustration or lower
  source fidelity. A single requested scene decodes 75% fewer pixels (an
  idealized RGBA backing surface 6 MiB → 1.5 MiB; not measured heap).
- My Journeys, Pip draft review and the saved-trip editor share one deferred
  route bundle. Home and everyday travel tools do not need to parse that trip
  editor to start. Keep existing keyboard focus after route loading. Browser assertions await the
  visible destination before checking its controls, not just the HTML load event.
- The mobile expense form now clears the previous trip selection before painting after navigation; a focused spending/export regression caught the brief stale selection during code splitting.
- Identical overlapping walking requests now share one cancellable request.
  A departing caller does not cancel other active consumers; the last caller
  leaving cancels the transport. Successful evidence remains bounded and
  short-lived; failures, different direction/time/date and transit are not
  incorrectly reused. Existing What If candidate limits and Geoapify credit
  safeguards remain in force.
- The shared Valhalla container now copies its Python runtime from a stage
  without the CLI binaries used only to build graphs, keeping the full build
  toolchain in the earlier stage. The seven files in the pinned wheel total
  42,266,152 B (40.31 MiB) uncompressed. This is a future image-content
  reduction, **not** freed cloud storage, current deployment package size,
  or a RAM estimate. No graph or live router was redeployed.

## Matched measurements

Sizes are exact logical bytes unless another unit is stated. The tracked Git
tree excludes `.git`, installed dependencies, generated local output and
test run artifacts. Static files count `public` and `src/assets`. Build
uses the same no-secrets Vite configuration; the initial JS/CSS are URLs
linked by the built HTML, with deterministic Gzip level 6 for comparison.

| Metric | Before | After | Difference |
|---|---:|---:|---:|
| Tracked files (7 removed/replaced, 7 added) | 954 | 954 | +0.00% |
| Git working tree bytes | 13,219,854 | 11,387,020 | -13.86% |
| Front-end production build bytes | 9,103,762 | 7,260,395 | -20.25% |
| Initial JavaScript (raw) | 896,224 | 633,166 | -29.35% |
| Initial JavaScript (Gzip) | 279,177 | 204,639 | -26.70% |
| Initial CSS (raw) | 229,350 | 128,229 | -44.09% |
| Initial CSS (Gzip) | 45,887 | 28,984 | -36.84% |
| Static resource bytes | 6,727,873 | 4,889,162 | -27.33% |
| npm runtime / development / root lock entries | 9 / 11 / 289 | 9 / 11 / 289 | 0% |
| Python explicit route / holiday dependency pins | 2 / 3 | 2 / 3 | 0% |
| Git bulk OSM/Valhalla graph archives | 0 | 0 | none tracked |
| Hosted road original data and deployed package bytes | Unmeasured | Unmeasured | no graph/package modified |
| Browser initial post-GC JS heap (long replay) | 3,404,796 | 3,352,768 | -1.53% |
| Browser sampled peak JS heap (15 loops) | 13,246,548 | 13,463,560 | +1.64% |
| Browser post-GC heap at loop 15 | 8,828,196 | 8,912,756 | +0.96% |
| Local Node backend RSS/peak (median bytes) | 111,837,184 | 112,312,320 | +0.42% |
| Hosted backend peak RSS (app and routers) | Unmeasured | Unmeasured | not exposed |
| Vercel historical records across 6 projects | 599 | no deleted records | 0 deleted; new Preview adds a build |
| Same-leg concurrent test transport POSTs | 2 | 1 | -50.00% |
| Sequential browser replay route POSTs | 17 | 17 | +0.00% |
| Metered supplier credits / hosted storage bill | Unmeasured | Unmeasured | no metered calls in this audit |

Local mobile-size first heading rendered, median of three cold Chromium contexts.
Loopback, mocked/no external APIs; not LCP, CDN timing, or production service latency.

| Screen | Before, ms | After, ms | Difference |
|---|---:|---:|---:|
| Home | 134 | 99 | -26.12% |
| Quick Start | 104 | 100 | -3.85% |
| Weather | 107 | 94 | -12.15% |
| Explore | 106 | 95 | -10.38% |
| Agenda | 120 | 110 | -8.33% |
| Currency | 142 | 105 | -26.06% |
| World Clock | 127 | 114 | -10.24% |
| My Trip | 122 | 126 | +3.28% |

The 15-loop browser test navigated within one SPA document through a synthetic
My Plan trip, opened a Leaflet map, checked the walk, ran a What If skip preview,
and revisited Explore, Weather, Quick Start and Home. Heap is sampled V8 JS
heap, not aggregate browser or GPU memory. Both warm tails flattened near
9 MB; the final listener counts were 191 → 195. This does not demonstrate
a repaired application leak or lower running peak. The local backend replay
used fresh Node processes and only unmetered loopback HTML, health and route
manifest reads. Its small increase is not a meaningful hosted-memory claim.

Unit/server, routing Python, browser regression, responsive and scoped
preview deployment checks are separate gates. No live account, backend heap
profile, or paid routing provider was exercised.

## Protection and open work

- No removable npm or Python dependency was established. The application
  keeps its 9 runtime and 11 development dependencies; the Python route
  runtime keeps 2 direct dependencies and holiday builds 3 explicit pins.
  Transitive lockfile versions were not altered.
- Inspected existing API/request controls for Weather, Events, Holiday,
  Currency, Attractions, Food, Firebase, OpenRouter, Cloudflare Workers AI,
  Geoapify and regional routes. Keep current cancellation, pricing and stale
  data rules, authenticated subscriptions and 95% credit guards. This change
  reduces one reproducible local route duplication; no broader supplier
  traffic or external fee reduction was measured.
- Preserve original OSM/GTFS inputs, active copies and rebuild evidence.
  Some apparent copies are symlinks. The tracked road lab has no bulk PBF,
  graph, JAR or GTFS archive. Inventory did not establish a safe disposable
  large remote graph. A separately executed Melbourne offline test kept
  real walk and car geometry without launching CLI binaries; this is local
  routing evidence, not a hosted regional re-verification.
- [Deployment retention review](WANDERWHIZ_DEPLOYMENT_RETENTION_REVIEW.md)
  lists exact historical candidates for explicit approval. Removing old
  records cannot lower runtime RAM. No permanent deletion or provider
  storage-meter change was performed.
- The principal remaining constraints are region-graph hosting/rebuild size
  and a safe global routing credit limit, not the retired images. Geoapify
  remains off even though its Preview-scoped key is configured. An approved
  free shared ledger and an authoritative billable returned-distance ceiling
  are still required. The Preview coverage manifest should retain all 14
  existing entries. Keep the 98% measurement target separate from configured
  coverage, and do not add a card, activate paid features or touch production
  data. Continue the outstanding items in the single master list.
