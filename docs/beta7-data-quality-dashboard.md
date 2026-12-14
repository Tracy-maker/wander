# Internal Data Quality Dashboard

Generate a private, offline HTML snapshot:

```sh
node scripts/data-quality-dashboard.mts "Melbourne" YYYY-MM-DD catalogue.jsonl operations.jsonl > quality.html
```

Use catalogue observations for the chosen public city. Pass that city's calendar date, not necessarily the operator's local date. The optional operations file accepts normalized observations described in OPERATIONS.md. Keep synthetic acceptance fixtures out of operational snapshots; there is no seeded dashboard data. When no observations are supplied, the dashboard says so. Each rate displays its denominator; different sample sizes and scope are not treated as equivalent.

The dashboard takes raw sample files locally and displays aggregate metrics only. Its generated HTML has no network calls or client-side scripts and is not routed from the public traveler app. Keep input files and snapshots in a private operator folder rather than committing or public-hosting them. Do not include private trips, notes, credentials, request bodies or full coordinates in timing samples. Catalogue entries must be public provider observations.

Known boundaries: this is a snapshot, not scheduled telemetry, authenticated hosting, city coverage benchmarking, or evidence of live Pip failover. The dashboard renderer was smoke-tested offline in Chromium at 390px and 1280px with synthetic acceptance inputs kept out of operational snapshots.
