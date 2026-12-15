#!/bin/sh
set -eu
cd /pilot
export WANDER_ROUTE_REGION="$(python3 -c 'import json; print(json.load(open("region.json"))["id"])')"
export WANDER_ROUTE_TIMEZONE="$(python3 -c 'import json; print(json.load(open("region.json"))["timezone"])')"
export WANDER_ROUTE_BOUNDS="$(python3 -c 'import json; print(json.dumps(json.load(open("region.json"))["bounds"]))')"
java -Xmx1100m -XX:ActiveProcessorCount=1 -jar /pilot/otp.jar --load --bindAddress 127.0.0.1 --port 18083 /pilot/graph &
jvm=$!
python3 /pilot/backend.py &
app=$!
trap 'kill "$jvm" "$app" 2>/dev/null || true' TERM INT EXIT
wait "$app"
