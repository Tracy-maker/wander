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
