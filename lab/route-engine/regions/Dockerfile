FROM eclipse-temurin:25-jre-noble AS builder
RUN apt-get update && apt-get install -y --no-install-recommends curl osmium-tool python3 tzdata && rm -rf /var/lib/apt/lists/*
WORKDIR /pilot
COPY build_region.py prepare_feed.py region.json /pilot/
RUN curl -fLSs --retry 2 --max-time 300 https://github.com/opentripplanner/OpenTripPlanner/releases/download/v2.9.0/otp-shaded-2.9.0.jar -o otp.jar && \
  printf "%s  %s\n" 112824122cd1a89e2dff6b5b3088ffbd4f04c3c0a400ca9f08f17b762f5325f6 otp.jar | sha256sum --check --status && \
  python3 build_region.py && \
  java -Xmx5g -XX:ActiveProcessorCount=3 -jar /pilot/otp.jar --build --save --abortOnUnknownConfig /pilot/graph
FROM eclipse-temurin:25-jre-noble
RUN apt-get update && apt-get install -y --no-install-recommends python3 tzdata && rm -rf /var/lib/apt/lists/*
WORKDIR /pilot
COPY --from=builder /pilot/otp.jar /pilot/otp.jar
COPY --from=builder /pilot/graph/graph.obj /pilot/graph/graph.obj
COPY --from=builder /pilot/graph/otp-config.json /pilot/graph/otp-config.json
COPY --from=builder /pilot/data/ /pilot/data/
COPY --from=builder /pilot/feed-checked-at /pilot/feed-checked-at
COPY backend.py route.py start-region.sh region.json /pilot/
EXPOSE 3000
ENTRYPOINT ["/bin/sh","/pilot/start-region.sh"]
