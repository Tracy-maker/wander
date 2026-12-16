# Regional routing expansion
The Route API publishes a read-only manifest describing configured routing coverage, not promises that every journey is routable. Configure only validated private /v1/check services. Routing engines—not Pip—calculate actual travel paths.
- Walking & driving: the optional wide-area road engine uses the same authenticated contract. Existing supported regions have priority; a road backend is never asked to fabricate a transit journey. Do not configure public OSM demonstration servers as production upstreams.
- Transit: enroll independent date- and mode-validated regional graphs through the server manifest. Match both endpoints by coordinates, not the itinerary's text label. Where no published schedule is usable, return no_verified_route or not_covered and show an official journey planner where available.
- Perth proof of concept: use the official [WA timetable feed](https://www.transperth.wa.gov.au/About/Spatial-Data-Access), and the [Geofabrik Western Australia extract](https://download.geofabrik.de/australia-oceania/australia/western-australia.html). Do not commit the source archives or generated graphs. Keep data attribution and distinguish static schedules from live transit.
- `prepare_feed.py RAW GRAPH SOUTH NORTH WEST EAST YYYY-MM-DD [... up to ten dates]` selects trips with a stop in the region and keeps calendar exceptions, full trips and linked shapes; it normalizes WA's header spacing and records the tested snapshot date range. OTP reads the resulting ZIP(s) with the local road extract. The wrapper checks the generated date window and freshness before returning routes. For a new region, use `WANDER_ROUTE_REGION`, `WANDER_ROUTE_BOUNDS` (JSON, same order), `WANDER_ROUTE_TIMEZONE` and optionally `WANDER_OTP_PORT`; the private wrapper accepts the existing token. Activate the public frontend only after a deployed engine has been verified on desktop and phone. No raw feeds are served to a browser.

For the container, assemble the provider configuration as `region.json` plus the shared router wrapper (`melbourne/{route,backend}.py`) and the region build files. The server registry is an environment variable and names, bounds, time zones and source URLs are configuration, not UI allowlists. Use a separate router token for new providers. Verify the region health and a travel-date sample before adding it to the live registry.

## Verified road-only graph, pending Preview hosting
Omit `gtfs` in a region config to build only the street network. This skips all
timetable download/preparation; it sets the OTP graph time zone explicitly
because there is no agency time zone, and the wrapper returns `not_covered`
for transit before contacting OTP. Advertise only `["walk","car"]` in the
gateway registry for this container. Keep any verified transit provider in a
separate registry row. Road-only enrollment does not imply transit, live
traffic, full country coverage, or a globally routable network.

`singapore-roads.json` uses the [Geofabrik OSM Malaysia, Singapore and Brunei extract](https://download.geofabrik.de/asia/malaysia-singapore-brunei/)
cropped to the separately declared service box. Credit [OpenStreetMap contributors (ODbL)](https://www.openstreetmap.org/copyright); link the official
[Land Transport Authority journey planner](https://www.lta.gov.sg/content/ltagov/en/getting_around/public_transport/plan_your_journey.html)
if applicable, not the unofficial timetable from the research graph.
Assemble the Docker build as documented above (copy this file as `region.json`).

Isolated evidence, not hosted: OTP 2.9.0, December 2026 source crop, no GTFS
(the build logged zero stops/patterns). Gateway → private Python → OTP returned
verified street-network geometry with Asia/Singapore timestamps for all six
public landmark probes on 16 December 2026 at 09:00:

| Public landmarks | Walk metres / seconds | Car metres / seconds |
| --- | ---: | ---: |
| Merlion Park → Gardens by the Bay | 2337.67 / 1869 | 2869.33 / 345 |
| Newton → Bayfront | 5313.09 / 4365 | 5642.19 / 652 |
| Orchard → National Gallery | 3111.20 / 2560 | 3392.16 / 439 |

All three transit requests were rejected by the registry; a direct authorized
backend check also returned `not_covered`. The walks and drives produced distinct
network polylines; time is a model estimate, not measured live travel time.
These are six checks in one new service box, not a global success rate.

## Global streets: hosting and quota gate
`ROUTE_ESTIMATE_WORLD_ROAD_URL` points to a private WanderWhiz-contract service;
the gateway appends `/v1/check`, sends date/time/mode and coordinate pairs, and
requires authorization. It is not a vendor endpoint. It only covers walking
and driving, and registered regional backends take precedence. The URL was
absent from the unified Preview and production environment metadata at the
time of this review. Do not enable it until a verified backend exists.

[Valhalla](https://github.com/valhalla/valhalla) is an open-source option with
separate [pedestrian/auto costing](https://github.com/valhalla/valhalla/blob/master/docs/docs/api/route/api-reference.md), but a planet-scale graph still
needs storage, memory, compute and update capacity; open source does not mean
hosted infrastructure is free. [openrouteservice](https://openrouteservice.org/restrictions/)
has provider quotas; public demos or a listed free tier are not automatic
permission to use them as a shared fallback. Prefer existing approved private
infrastructure with no paid upgrade, a hard capacity stop, batch-built OSM
extracts and attribution. A new provider cannot be assumed zero-cost from a
per-instance gateway limiter. Region rollout is Preview-only following
independent permission, license, resource, security, and real-service checks.
