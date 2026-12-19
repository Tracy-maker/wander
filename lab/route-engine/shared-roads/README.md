# Shared street-network engine

An OSM-backed Valhalla process accepts the existing authenticated `/v1/check`
contract for walking and driving, independently of OTP transit. It does not
choose a backend by city. One graph build accepts multiple reviewed extracts,
or a single larger snapshot; coverage comes from graph data. The build produces a
versioned snapshot manifest with source hashes and tile sizes; publish and mount
graph artifacts outside Git. Do not combine overlapping extracts without a checked
OSM merge or a single upstream snapshot. Add coverage by building a new graph
artifact, not redeploying a routing application for every city.

Python 3.12: install the pinned `requirements.txt`, then:

```sh
python build_snapshot.py /data/new-snapshot /data/extract-a.osm.pbf /data/extract-b.osm.pbf
export WANDER_VALHALLA_CONFIG=/data/new-snapshot/valhalla.json
python server.py
```

Set `WANDER_ROUTER_BEARER` through an isolated server secret (16+ characters).
Keep the service protected; the default bind is loopback. `/health` checks
process liveness, not geographic coverage. This adapter only uses local tiles
and reads no live traffic or metered provider API. It fails closed on unsnappable
points, unverified scheduling restrictions, ferry geometry and unsupported
transit. Local departure and arrival time zones are resolved by coordinates.
Geometry and distances come from the graph; endpoint straight-line separation
is used only to reject oversized requests, never returned. One active native
query with bounded connections and road travel limits protects the runtime.

## Evidence and rollout gate

[One shared engine, two continents](../../../docs/data-audits/2026-12-17-shared-road-engine.json):
4/5 walks and 4/5 drives returned validated network shapes through the actual
gateway, including a drive case the prior OTP road-only experiment did not
verify. One Ribeira Grande pair was rejected in both modes because no suitable
edge was found within the configured snapping distance; do not replace the
existing working, regional OTP stack with this test graph. All five scheduled
transit requests were rejected by the road-only service. The four walking
results also passed What If's real-network evidence validator. These are targeted
local probes, not independent accuracy, browser, hosted or worldwide acceptance.

For world service, use the same engine with a reviewed planet-scale immutable
tile artifact and a refresh/swap pipeline, with storage, build resources,
egress/quotas and rollback bounded before activation. The 26 MB test graph
provides no evidence that a planet artifact fits free hosting. Do not announce
global coverage on the basis of a configured URL; test actual dated pairs
across six continents and keep legacy regional priority. Use official [Valhalla
tile building guidance](https://valhalla.github.io/valhalla/building/) and
credit [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
The public Valhalla demo is not the app backend. [TomTom
Freemium](https://docs.tomtom.com/platform/documentation/my-tomtom/plans-balance-and-top-ups)
may be an interim shared walk/car provider under a verified plan, but its
[market coverage](https://docs.tomtom.com/routing-api/documentation/tomtom-maps/v1/product-information/market-coverage)
is not a global guarantee and no key/calls are configured. Geoapify's general
FAQ is insufficient for zero-overage because its [usage terms](https://www.geoapify.com/terms-and-conditions/)
reserve additional charges. Preserve the separately governed [GTFS path](../../../docs/GTFS_CATALOG.md).

The shared worker refuses to start without a local graph. Configure either a
mounted tile directory or one local tile archive; an archive never silently
falls back to a stale tile directory. Runtime tile URLs are disallowed. The
pinned Valhalla native synchronized LRU evicts graph tiles under a configurable
32–256 MiB tile cache budget (`WANDER_VALHALLA_CACHE_MIB`, default 128).
This is not a process-memory budget and does not imply Australia's or the
world's graph fits any free host. Transit still uses separate dated GTFS/OTP
data. Tests of a new host must confirm provisioned storage, computation,
network egress, rollback, no overage, and the regional Preview access policy.

### Build one portable artifact

`python build_snapshot.py /data/next --tile-extract /data/*.osm.pbf` produces
`tiles.tar`, its pinned runtime configuration and a SHA-256 manifest. The
archive is uncompressed for native memory mapping. The publish directory is
created only after the build and archive checks pass; keep the previous
approved snapshot on the host and swap by version. Disconnected jurisdictions
can share one graph, while gaps, borders and ferries still require real probes.
A six-country trial uses a single 58,327,040-byte archive; see the
[route rotation evidence](../../../docs/data-audits/2026-12-17-six-continent-road-rotation.md).

### Deploy and update one regional pack (Preview only)

`pack-catalog.json` assigns data footprints from the source lock to independent
builds. Materialize the pack without touching its siblings:

```sh
python -B lab/route-engine/shared-roads/materialize_pack.py islands-mainland /tmp/road-pack
```

Deploy only that directory to the existing protected router project, with a
non-production git ref and no deployment target override. Confirm the deployment
is Preview (`target: null`), the exact Vercel project and immutable deployment
URL match, and native startup probes passed. In the app's unified Preview branch
only, update the corresponding target in `ROUTE_ESTIMATE_SHARED_PACK_TARGETS`:

```json
{"schema":1,"targets":[{"pack":"islands-mainland","url":"https://verified-immutable-deployment.vercel.app","trustedUrl":"https://verified-immutable-deployment.vercel.app","zeroOverage":true}]}
```

Keep the previous immutable deployment for rollback. Update/redeploy only the
small app gateway to pick up its branch variables, not the other data pack.
Both stops must match the same verified footprint; neighboring graphs are not
joined at runtime. Use a reviewed, overlapping/connected graph before claiming
boundary coverage. The gateway does not request the selected pack until a route
is requested. Each container uses native indexed mmap tiles and LRU; timestamps
and private itineraries are not persisted for caching. This is load-on-request
per hosted pack, not remote arbitrary tile downloads or a planetary graph.

If an already-built local archive does not fit the source upload budget, seal it
into a small standalone router build context instead of publishing the graph:

```sh
python -B lab/route-engine/shared-roads/seal_offline_graph.py package \
  /path/to/validated-snapshot /path/to/reviewed-pilot.json /tmp/sealed-router-context
```

The project limits the upload context to less than 90 decimal MB and preserves
the 384 MiB uncompressed archive cap. The Docker build expands only its local
gzip, verifies the reviewed byte count and hashes, and still validates the
Valhalla archive before startup. Do not use this to skip the protected-host,
free-quota, runtime health, or rollout checks above. A working compressed
context is not hosted route coverage.

### Country-scale intake (no deployment)

Run `python country_batch.py australia > AU-candidates.json`. The argument is
a country extract ID in Geofabrik's official public catalogue, not an app city.
This reads one capped catalogue and performs bounded parallel HEAD checks for
its direct children. A repeat captures changes in available sizes and reported
timestamps. A failed HEAD stays unknown; a matching timestamp is not a content
digest, and an extract that fits the input cap may still exceed the graph cap.

To build a candidate that fits:

1. Review the dated public Geofabrik PBF and its license, verify the extent,
   record its byte count and SHA-256, and keep it in the existing source lock.
   Do not let the planner's mutable latest URL replace a reviewed source.
2. Assign reviewed sources and actual smoke itineraries to a new versioned
   pack. Run `python materialize_pack.py PACK_ID NEW_CONTEXT` then
   `python NEW_CONTEXT/stage_preview_graph.py NEW_CONTEXT/pilot-sources.json NEW_GRAPH`
   in the pinned build runtime. An already reviewed local copy can be
   passed with `--local-sources DIR` under the same byte and digest checks.
   Staging rejects over-budget packages or changed source bytes; a failed build
   leaves the previous graph in place. Promote only after native smoke and
   trusted Preview verification, never from this metadata report.
3. For an oversized input, prepare smaller extracts offline from one reviewed
   parent snapshot and review their bounds and source hashes. Separate packs
   are not implicitly connected: a cross-border trip needs both endpoints
   in the same verified graph, or a separately validated graph connector.
   Do not advertise overlapping boxes, detached islands, or metadata checks
   as connected road coverage.

A 2026-12-18 public HEAD pass measured Australia at 983,471,764 bytes and
Queensland at 200,991,820, both over the 134,217,728-byte single-source cap.
ACT, NT, SA, TAS, WA and six offshore extracts fit that source cap individually;
NSW and Victoria did not return reliable size metadata on this run. None of
these HEAD results prove a build, an independent host budget, or a route.

After source review and immutable locking, use the same batch runner for all
countries. Pass explicit reviewed pack IDs and a total exact input allowance.
The default is a dry run; adding `--build-into` stages local graph artifacts
serially under an existing directory, and `--local-sources` reuses local PBF
files after matching the lock. Pack paths are versioned by input and build
files. Existing artifacts are not overwritten or counted as rechecked.
Each pack is staged atomically, and a failed pack does not prevent subsequent
reviewed packs from building. This is not a deployment tool, and does not
assert cross-pack links.

```sh
python -B build_batch.py islands-mainland au-southeast-261212 --max-input-bytes 160000000
```

### Offline adaptive partitioning

`partition_batch.py` processes a reviewed local OSM parent with `osmium` and the
pinned Valhalla environment. Supply an immutable SHA-256, the source bounds and
the smaller desired core, in **south north west east** order. Use a fresh
destination with free scratch space. An oversized clip is split along its
longer physical dimension, then measured again; graph output size is also
checked. A reviewed `--corridor` is extracted from the same parent into one
complete graph. Corridor footprints are not marks of connectivity by themselves.

```bash
python -B partition_batch.py parent.osm.pbf new-graph-batch --sha256 "$PARENT_SHA256" \
  --source -38.02 -37.53 144.68 145.30 --core -37.95 -37.62 144.74 145.23 \
  --max-clip-bytes 40000000 --halo-km 8 --max-depth 2 \
  --corridor -37.83 -37.75 144.90 145.08
```

This command publishes a local manifest and hashed immutable archives only.
Use public, ordered road fixtures including cross-boundary cases to validate
the candidate in the native runtime. Do not serve from the manifest alone,
join unrelated graph tar files, count invented connectors, or infer hosted
availability from offline results. See the [measured capacity, serving
constraints and fallback options](../../../docs/data-audits/2026-12-17-shared-road-hosting.md).
