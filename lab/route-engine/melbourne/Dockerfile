FROM eclipse-temurin:25-jre-noble AS builder
RUN apt-get update && apt-get install -y --no-install-recommends curl osmium-tool python3 tzdata && rm -rf /var/lib/apt/lists/*
WORKDIR /pilot
COPY prepare.py limit_gtfs.py /pilot/
RUN mkdir graph data raw && \
  curl -fLSs --retry 2 --max-time 180 https://github.com/opentripplanner/OpenTripPlanner/releases/download/v2.9.0/otp-shaded-2.9.0.jar -o otp.jar && \
  printf "%s  %s\n" 112824122cd1a89e2dff6b5b3088ffbd4f04c3c0a400ca9f08f17b762f5325f6 otp.jar | sha256sum --check --status && \
  curl -fLSs --retry 2 --max-time 180 https://download.bbbike.org/osm/bbbike/Melbourne/Melbourne.osm.pbf -o melbourne.osm.pbf && \
  curl -fLSs --retry 2 --max-time 180 https://opendata.transport.vic.gov.au/dataset/3f4e292e-7f8a-4ffe-831f-1953be0fe448/resource/8af7737c-5c9e-4022-aa98-911aa04370a7/download/gtfs.zip -o vic.zip && \
  date +%s > feed-checked-at && \
  python3 prepare.py vic.zip raw && \
  dates="$(python3 -c 'from datetime import datetime,timedelta; from zoneinfo import ZoneInfo; t=datetime.now(ZoneInfo("Australia/Melbourne")).date(); print(*(t+timedelta(days=i) for i in range(8)))')" && \
  python3 limit_gtfs.py raw graph $dates && \
  cp graph/*-gtfs.zip data/ && \
  osmium extract -b 144.82,-38.00,145.11,-37.72 -s complete_ways -o graph/melbourne.osm.pbf melbourne.osm.pbf
COPY otp-config.json graph/otp-config.json
RUN java -Xmx5g -XX:ActiveProcessorCount=3 -jar /pilot/otp.jar --build --save /pilot/graph
FROM eclipse-temurin:25-jre-noble
RUN apt-get update && apt-get install -y --no-install-recommends python3 tzdata && rm -rf /var/lib/apt/lists/*
WORKDIR /pilot
ENV WANDER_ROUTE_REGION=melbourne
COPY --from=builder /pilot/otp.jar /pilot/otp.jar
COPY --from=builder /pilot/feed-checked-at /pilot/feed-checked-at
COPY --from=builder /pilot/graph/graph.obj /pilot/graph/graph.obj
COPY --from=builder /pilot/data/ /pilot/data/
COPY otp-config.json /pilot/graph/otp-config.json
COPY backend.py route.py start.sh /pilot/
EXPOSE 3000
ENTRYPOINT ["/bin/sh","/pilot/start.sh"]
