# WanderWhiz route estimates

The web app uses its own same-origin route-estimate API. Routes are calculated
on request, not automatically while browsing the itinerary. Any returned
travel time is for planning only. No availability or traffic is inferred.
Source uncertainty and missing routes bring up an in-place official-source
dialog; it never changes an itinerary. Private itinerary titles, IDs and notes
are not passed to the routing engine, only two coordinates, local time and the
selected mode.

Tokyo is the first on-site route profile. Missing operators are not treated as
no service. The routing service is deployed separately from the frontend. It
must be protected with a different random secret per environment and set as
`WANDER_ROUTER_BEARER` only on that service, and as `ROUTE_ESTIMATE_TOKEN`
on the existing WanderWhiz API. Set its authenticated server origin
`ROUTE_ESTIMATE_TOKYO_URL` on WanderWhiz, never in a client variable. Without
that configuration the page falls back to the official links and does not
provide an estimate. Do not use shared public routing demo servers.

Build with the enclosed Dockerfile in this directory. Only the HTTP bridge is
external; OpenTripPlanner is bound to loopback. The bridge rejects requests
without server authorization. Service geography is bounded; static transit
is blocked once the data-build check is more than 14 days old.
Use the timetables' service periods to check results before a refresh.

Source credits: Bureau of Transportation, Tokyo Metropolitan Government /
Association for Open Data of Public Transportation; [official bus data](https://ckan.odpt.org/en/dataset/b_bus_gtfs_jp-toei).
OpenStreetMap street data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
(ODbL), via the [BBBike Tokyo extract](https://download.bbbike.org/osm/bbbike/Tokyo/).
The Dockerfile documents the inputs and regional extraction needed to
reproduce the road graph. Transit geometry is only displayed for verified
operator shapes; schedule-only rail legs remain text.

The second profile under `melbourne/` is for the inner-Melbourne pilot and uses
Transport Victoria's [GTFS Schedule](https://opendata.transport.vic.gov.au/dataset/gtfs-schedule),
with scheduled days clipped to a rolling short window at build time. Configure
its separate server-only `ROUTE_ESTIMATE_MELBOURNE_URL` and the same authorized
routing bearer credential. The Vercel build must not expose incompatible
regions as working. Existing users outside Tokyo and Melbourne don't see the
pilot controls.
