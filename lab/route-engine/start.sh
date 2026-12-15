#!/bin/sh
set -eu
java -Xmx1100m -XX:ActiveProcessorCount=1 -jar /pilot/otp.jar --load --bindAddress 127.0.0.1 --port 18083 /pilot/graph &
jvm=$!
python3 /pilot/backend.py &
app=$!
trap 'kill "$jvm" "$app" 2>/dev/null || true' TERM INT EXIT
wait "$app"
