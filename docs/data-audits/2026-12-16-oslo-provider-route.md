# WW-052 Oslo provider preflight

Oslo is outside the existing 14-city/42-mode E8 sample. A new bounded query to [Entur’s official open Journey Planner](https://developer.entur.no/docs/open-services/journey-planner) used public points near Oslo Central Station and Frognerseteren, not private user data. The [dated evidence](2026-12-16-oslo-provider-route.json) includes coordinates, aimed local times, returned mode, line, and the provider’s segment distance. On the sampled Saturday the provider planned metro line 1, Jernbanetorget 09:07 → Frognerseteren 09:45, between short foot segments. The metro distance is provider-supplied, not an independent measurement. Duration 2,519 s represents the planned pattern (starts 09:03:25); it excludes the time from the requested 09:00 to that departure.

This verifies one itinerary from an external provider only. It neither changes the E8 counts nor proves that any WanderWhiz environment routes Oslo, that transit operates as scheduled, or that a static feed is usable. The previously indexed Ruter archive URL returned HTTP 404, so no archive from that URL was ingested and no conclusion about its replacement or availability of transit follows. The official [timetable catalogue](https://developer.entur.no/open-data/timetable) describes downloadable data and its rate guidance. [Entur terms](https://developer.entur.no/terms-of-service) require identification for API use, attribution, license link and an indication of modifications; general product rollout would also require reviewing transmission of user coordinates to a new third party. No unrequested integration was enabled.

For a confirmed, permitted static GTFS ZIP, the offline, standard-library preflight can distinguish unavailable service days and missing anchors from a directed, boardable/alightable scheduled segment:

```sh
python -B scripts/global-coverage/gtfs_provenance.py /tmp/reviewed-feed.zip \
  --origin Jernbanetorget --destination Frognerseteren \
  --date 2026-12-19 --date 2026-12-25 --route-type 1
```

The script does not fetch, extract, publish or route; it checks the date's service calendar and exceptions, direction and basic stop restrictions and outputs bounded counts and SHA-256 provenance. Use stop names scoped to the reviewed regional file; homonymous stops or intermediate boarding restrictions may require stricter operator review. A feed pass is insufficient for app coverage: a local backend must separately pass mode/date/API/Preview checks, including negative controls, before any registry work.
