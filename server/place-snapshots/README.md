# Verified offline backup for nearby food
The Explore API tries its existing live sources first. During an outage, a reviewed local map snapshot may supply known mapped restaurants only inside its recorded area and for the requested cuisine and distance. The backup never replaces a confirmed empty live search, expires after fourteen days and must be labeled previously checked. Map entries do not establish current opening hours or business status. This is not a list of cities that Explore supports.

Snapshot map data: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Geometry and observations retain their linked OSM identifiers and snapshot source URL. This modest extract is distributed under the same licence. The full data source is linked in each snapshot record.

Refresh locally from a licensed region PBF, clip to the reviewed bounding box, and filter to mapped food types:
1. `osmium extract -b WEST,SOUTH,EAST,NORTH -s complete_ways` followed by `osmium tags-filter ... nwr/amenity=restaurant,cafe,fast_food,food_court`.
2. `osmium export ... --add-unique-id=type_id -f geojsonseq`.
3. `python scripts/place-snapshots/build_open_food.py INPUT OUTPUT --bounds SOUTH WEST NORTH EAST --checked-at SOURCE_ISO_TIME --source URL`. Use the original PBF replication timestamp rather than the build time. Review the output's bounds, source and area samples before replacing a snapshot.
