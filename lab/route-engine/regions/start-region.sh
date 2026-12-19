#!/bin/sh
set -eu
cd /pilot
export WANDER_ROUTE_REGION="$(python3 -c 'import json; print(json.load(open("region.json"))["id"])')"
export WANDER_ROUTE_TIMEZONE="$(python3 -c 'import json; print(json.load(open("region.json"))["timezone"])')"
export WANDER_ROUTE_BOUNDS="$(python3 -c 'import json; print(json.dumps(json.load(open("region.json"))["bounds"]))')"
export WANDER_ROUTE_ROAD_ONLY="$(python3 -c 'import json; print("0" if json.load(open("region.json")).get("gtfs") else "1")')"
# Keep engine processing below the loopback and upstream limits.
export WANDER_REGIONAL_ROUTING_BUDGET=1
printf '%s\n' '{"server":{"apiProcessingTimeout":"PT10S"}}' > /pilot/graph/router-config.json
java -Xmx1100m -XX:ActiveProcessorCount=1 -jar /pilot/otp.jar --load --bindAddress 127.0.0.1 --port 18083 /pilot/graph &
jvm=$!
python3 /pilot/backend.py &
app=$!
trap 'kill "$jvm" "$app" 2>/dev/null || true' TERM INT EXIT
wait "$app"
