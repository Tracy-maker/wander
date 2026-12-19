# Shared road acceptance: six-continent targeted rotation, 2026-12-17

This is a targeted rotation through real OSM road data, not an estimate of global
coverage. The twelve cases include six newly rotated cities, two edge-city
locations, one intentionally disconnected island pair and three fixed historical
controls. Use the existing WW-052 stratified sampler for representative coverage;
this cohort is for a practical deployment proof. Only the eight new road pairs
were supplied in the local graph; the fixed cells cannot check legacy regions
through this local graph.

- **Source:** Geofabrik OSM extracts for Belize, Djibouti, Fiji, Liechtenstein,
  Maldives and Suriname (approximately
  28 MiB of compressed source data). See the [licence and attribution](https://www.openstreetmap.org/copyright).
  One Valhalla 3.9.3 command produced 485 tiles, 57,439,984 tile bytes and a single
  **58,327,040-byte** read-only archive. SHA-256:
  `e28b277f8bac44e422e6f0fa27eeb85efb81d1a40dd1662802930ddee536f19e`.
  One process memory-mapped the archive using a 32 MiB tile cache; this is
  not a total RAM measurement.
- **Actual calculation (local app HTTP gateway, no route mocks):** walk **8/8**
  and drive **8/8** on intended new road pairs (8/12 each across the complete
  matrix including controls). Verified decoded road geometry, endpoint
  proximity, distance and zone-correct elapsed time. These checks are not
  turn-by-turn road/legal or independent journey-time audits. See the
  [machine-readable evidence](2026-12-17-six-continent-road-rotation.json).
  The isolated Malé–Villingili crossing did not return a road route in either
  mode. The driving search initially returned a misleading service outage;
  after recognizing Valhalla code 442 (no path), it returns no verified route.
- **What If:** existing Map and Walk Less use the same route endpoint and reuse
  exact successful walking queries. A real Malé lookup passed through both
  with one underlying request and identical time/distance/geometry. Transit
  remains independent; the shared graph does not provide transit.
- **Hosted status:** the unified Preview manifest still lists only Perth.
  Checking the manifest or viewing the UI is not a successful route query.
  This archive has **not** been mounted on Preview and no new online route
  coverage is claimed. There were no commercial route API calls.

## Hosting decision
- [Geofabrik Australia](https://download.geofabrik.de/australia-oceania/australia.html)
  lists roughly **938 MB** of compressed source data; the official
  [weekly planet extract](https://planet.openstreetmap.org/) is roughly
  **90 GB** compressed. Neither is a routing graph. Measure the built graph
  and memory separately before estimating capacity. The prior 477 MB Tokyo
  pilot footprint includes dependencies, not only graph data.
- The [Vercel limits](https://vercel.com/docs/limits) specify a 100 MB Hobby CLI
  source-upload cap and the [standard Python bundle limit](https://vercel.com/docs/functions/limitations)
  is 500 MB; larger Functions have [separate eligibility](https://vercel.com/changelog/vercel-functions-can-now-be-up-to-5-gb-in-package-size).
  A small shared archive is suitable for testing packaging, not proof that
  a national graph plus runtime fits the existing Hobby deployment.
- [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/) can bill beyond
  included storage/operations; not a hard-stop solution. The default
  [Hugging Face CPU Basic](https://huggingface.co/docs/hub/spaces-overview)
  scratch volume is not persistent, and creating a new compute Space requires
  a paid plan. Neither was provisioned.
- Next deployment gate: one protected, no-overage shared host with a
  read-only mounted graph; versioned source and artifact, explicit capacity
  and activation only after checks. Preserve existing regional priority.
  Verify representative fixed and rotating pairs through the same Preview
  gateway before advertising new coverage. Do not use a public demo or
  borrow production credentials.
