# Southeast Australia road-pack release candidate (2026-12-18)

`au-southeast-261212` is a data-only pack on the existing spatial index, build
budget, Valhalla runtime and gateway. It restores the legacy Melbourne core
candidate (-38.00 to -37.72, 144.82 to 145.11); it does not claim Victoria,
GTFS, live traffic, or connections to another graph. The existing Tokyo, Perth,
and three shared pack bindings are untouched. An unbound pack is invisible
to the application's route manifest, including on production.

| Real local build from checked OSM PBF | Measured |
|---|---:|
| [BBBike Melbourne source](https://download.bbbike.org/osm/bbbike/Melbourne/), 2026-12-12, ODbL | 90,962,504 B |
| Shared stage output (Valhalla 3.9.3, 2 build threads) | 20 tiles, 194,590,720 B |
| Native server startup with reference checks, on 32 MiB tile cache | 477.6 ms, 106,028 KiB peak RSS |
| Grand Hyatt vicinity → Melbourne Museum → Queen Victoria Market → Royal Botanic Gardens → return, Walk | 4/4 legs; 8.253 km / 5,912 s |
| Same ordered day, Drive | 4/4 legs; 12.311 km / 1,023 s |

Both days also passed eight real road requests through the existing app gateway
and the actual local native server; the test shim only supplied local
transport and substituted a fake deploy identity, not distances or geometry.
These are not Vercel trust, online readiness or browser results. The
positive routes returned multi-vertex road paths; the input-only source
halo is not advertised as a routable corridor. The source was SHA-256
locked; if the upstream rotating file changes, the build must fail until a
fresh revision is reviewed or the original reviewed bytes are provided.

Use `python lab/route-engine/shared-roads/materialize_pack.py au-southeast-261212 <new-build-dir>`
to prepare the existing isolated container template. Use only an approved true
Preview deployment with its immutable exact origin and no-overage capacity;
do not replace the existing road service or carry any live-production
credentials over. Add only this pack's binding to the unified Preview once
its native health, trusted Gateway route, full-day browser Walk and Drive,
and unchanged Tokyo/Perth routes are verified. Melbourne transit and
Tokyo transit remain separate release gates.
