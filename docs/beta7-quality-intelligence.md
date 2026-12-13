# Beta 7: Quality & Intelligence

Base: main after PR #118 (2e97a70); the deployed Beta 6 branch 119-first-trip-flow (f2dccd7) is unchanged. Beta 7 is development only. No new credentials, dependencies, deployed toggles or user-data migration.

## Current state

- Implemented: guest-first planning, city-aware Explore-to-Trip flow, explicit day selection, manual stop editing, one-stop alternative preview, separate original-currency accounting, notes, visited-state tracking, itinerary/expense exports, account backup and an opt-in cloud workspace.
- Already present but needs improvement: provider-specific normalization, duplicate/expiry filters, fallback and cache paths, operator latency summaries, itinerary time-conflict checks, and archive/spending insights. These are not yet one cross-source quality contract or a complete post-trip narrative.
- New work: a unified catalogue-quality report with documented denominators; a typed deterministic decision engine spanning weather/time/budget/evidence; a full-day review, a unified personal archive report, and a light internal monitoring surface after bounded collection exists.
- Risks and external dependencies: a good local test does not prove two-device production sync or an actual Cloudflare takeover. Geometric distance is not travel time; absence of opening hours or weather data is not a confirmation. Provider coverage, latency, and available quota must be measured, not filled in from fixtures.

## Architecture and screens

Reuse TypeScript + React + existing provider adapters and local trip data. Normalize publicly sourced catalogue observations before validation, aggregate only allowed counts for operator reporting, and never ingest private trip records into catalogue monitoring. A separate decision engine consumes scoped itinerary, date, weather and original-currency facts, returns structured issues, then optionally lets Pip explain them. The model never writes data. Existing itinerary review should show before/after, evidence and unknowns, and confirm against the current revision. Report generation reads the existing archive and ledger, without new canonical storage.

No new top-level traveler navigation. Keep homepage, Pip and the island Quick Start. Put an optional “Review this day” in the itinerary, a “Trip report” under completed trips, and keep operator reporting off the consumer site until a private access model, retention and actual measurement flow are verified.

| Phase | Deliverable | Release gate |
| --- | --- | --- |
| P0 | Branch from merged main, keep baseline settings and recovery path | Full browser, unit/API and emulator checks; two isolated test devices prove non-overlapping changes and conflict pause without touching real trips; provider canary/fallback tested separately with bounded requests; record last known good deploy. |
| P1 | Local quality report first; source adapters and private analytics later | Missing fields not counted as valid; events use source-local inclusive end date; same-name activities on different days remain distinct; test differing coverage by city; never present fixture counts as live. |
| P2 | Rule checks and Pip explanation, then optional full-day proposal | Rain + outdoor activity produces an evidenced flag; no forecast shows unknown; no invented route time or opening hours; compare expenses by currency; no save on cancel, stale revision, or model failure; no edits to visited stops, notes or ledger. |
| P3 | Post-trip report from existing trip, receipts and notes | Confirmed visits separated from planned stops; retain original currencies; produce daily/category subtotals, map links and optional notes; export locally with a clear inclusion choice. |
| P4 | First-use and performance polish | Two hero actions; no sign-in gate; test phone and desktop plus keyboard; confirm new users can complete the core flow and measure before/after before claiming an improvement. |

## First increment: local catalogue quality report

Run `node scripts/catalogue-quality-report.mts public-catalogue.jsonl YYYY-MM-DD` on a normalized **public** sample scoped to a single city. Pass the as-of date in that city's calendar. Required fields for completeness: kind (place/event), name, city, syntactically valid uppercase countryCode, numeric latitude and longitude in range, observation timestamp with time zone, recognized source, and for events a valid inclusive start/end range. This is structural validation, not independent verification of where a venue is or whether it is open. Exact candidates use normalized names and coordinates rounded to four decimal places; repeated events on different start dates are not duplicates. Same-day sessions can still match, so treat them as review candidates, not as records to merge automatically. Recognized source values are OpenStreetMap, Wikidata, Ticketmaster, Headliner, Live Music Locator, and other; missing or unrecognized source prevents completeness. Ratios use records with the necessary fields and are null when there is no denominator. Expired events remain counted for diagnosis; the report never modifies catalogues.

The script is offline and emits aggregates only. No live collector, operations dashboard, or metrics pipeline has been launched. Fixture results belong to tests only, not production evidence. Reuse the existing operations report for normalized service timings.
