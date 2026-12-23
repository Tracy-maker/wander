FROM eclipse-temurin:25-jre-noble AS builder
RUN apt-get update && apt-get install -y --no-install-recommends curl osmium-tool && rm -rf /var/lib/apt/lists/*
WORKDIR /pilot
RUN mkdir graph data && \
  curl -fLSs --retry 2 --max-time 180 https://github.com/opentripplanner/OpenTripPlanner/releases/download/v2.9.0/otp-shaded-2.9.0.jar -o otp.jar && \
  printf "%s  %s\n" 112824122cd1a89e2dff6b5b3088ffbd4f04c3c0a400ca9f08f17b762f5325f6 otp.jar | sha256sum --check --status && \
  curl -fLSs --retry 2 --max-time 180 https://download.bbbike.org/osm/bbbike/Tokyo/Tokyo.osm.pbf -o tokyo.osm.pbf && \
  curl -fLSs --retry 2 --max-time 90 https://api-public.odpt.org/api/v4/files/Toei/data/ToeiBus-GTFS.zip -o data/toei-bus-gtfs.zip && \
  curl -fLSs --retry 2 --max-time 90 https://api-public.odpt.org/api/v4/files/Toei/data/Toei-Train-GTFS.zip -o graph/toei-train-gtfs.zip && \
  date +%s > feed-checked-at && \
  cp data/toei-bus-gtfs.zip graph/ && \
  osmium extract -b 139.57,35.55,139.85,35.79 -s complete_ways -o graph/tokyo.osm.pbf tokyo.osm.pbf
COPY otp-config.json graph/otp-config.json
RUN java -Xmx4g -XX:ActiveProcessorCount=3 -jar /pilot/otp.jar --build --save /pilot/graph
FROM eclipse-temurin:25-jre-noble
RUN apt-get update && apt-get install -y --no-install-recommends python3 tzdata && rm -rf /var/lib/apt/lists/*
WORKDIR /pilot
COPY --from=builder /pilot/otp.jar /pilot/otp.jar
COPY --from=builder /pilot/feed-checked-at /pilot/feed-checked-at
COPY --from=builder /pilot/graph/graph.obj /pilot/graph/graph.obj
COPY --from=builder /pilot/data/toei-bus-gtfs.zip /pilot/data/toei-bus-gtfs.zip
COPY --from=builder /pilot/graph/toei-train-gtfs.zip /pilot/data/toei-train-gtfs.zip
COPY otp-config.json /pilot/graph/otp-config.json
COPY backend.py route.py start.sh /pilot/
EXPOSE 3000
ENTRYPOINT ["/bin/sh","/pilot/start.sh"]
