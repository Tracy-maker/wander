# Beta 7 development evidence

Not a production release. This branch is 0.2.0-beta.7; main and the production alias remain Beta 6.

| Stage | Completed on this branch | Still open |
| --- | --- | --- |
| P0 | Started from main with Beta 6 coverage and retained the release branch. Recorded a gated release/rollback plan. | Final browser and cross-browser regression on Beta 7; two real test-device checks and controlled fallback acceptance. |
| P1 | Added an offline operator report for public sample quality, with source counts and measured denominators. | Provider adapters and normalized cache/failure contracts; actual sampling; internal dashboard and access policy. |
| P2 | Added a pure TypeScript review core that reuses time-conflict rules and distinguishes confirmed issues, potential risk and insufficient evidence, with basis and resolution options. No write path. | UI, verified input adapter, forecast freshness rules, journey-level route evidence, candidate ranking, Pip explanation, and confirm/save integration. |
| P3 | Identified reusable archive, original-currency ledger, visits and notes. | Report rendering, save/export and privacy controls. |
| P4 | Preserved the existing guest-first interface. | Mobile and desktop walkthroughs, first-user tests, and performance measurement. |

## Test coverage in this increment

- Catalogue: exact duplicate candidates, distinct recurring dates, end-date handling, unknown denominators, invalid coordinates/provenance, and aggregation without names or coordinates.
- Decisions: overlapping times, day/city-matched rain risk, missing or bad forecasts, same-currency linked expenses only, unknown inputs, and no mutation. Fixtures are not operating measurements.
- No live data collection or new integration is enabled.

Local verification for these branch commits: TypeScript type-check, Vite build and all 283 unit/API tests passed. Full browser acceptance has not yet been run on Beta 7.
