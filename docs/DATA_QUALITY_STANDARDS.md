# Data quality and global coverage

Follow [global coverage testing](GLOBAL_COVERAGE_TESTING.md), existing provider documentation, country/subdivision research and holiday audits. Reuse Python scripts, GitHub Actions, and the Data Quality Dashboard. Keep source/licensing, scope, validity window, query timestamp, city/region/country and stable IDs (never names alone) wherever the contract allows. Normalize first, then deduplicate with auditable matching and support conflicts as uncertainty.

- Keep separate observations for covered, confirmed empty, single-source empty, partial, stale, timeout/network failure, rate limit, unsupported region, and client or backend logic errors. A 200 can carry a data gap. Record missingness and scope next to results.
- Sample 30% regression, 50% stratified randomized exploration, 20% edge/weak; rotate with deterministic seed and persisted history. Cover all six populated continents, city sizes, islands, remote/border areas, locales, currencies, time zones and dates. Record eligible denominator, sampled counts and reasons, but make no global coverage percentage from a hand-picked sample. Monitor accuracy, freshness, dedupe, service availability and failure classes.
- Preserve sources and freshness for real road/GTFS/OTP; record mode/required feeds and supported dates. Straight-line range is a map/search measure, never travel. OSM facility status must be explicit and sourced; absence is unknown, not false. Do not infer live price, rating or availability from general place data. Official holidays and actual dated events need appropriate reliable evidence.
- Prices, forecasts, currency rates and actual receipts keep separate provenance and timestamps. No trusted FX means original currency remains; estimate and paid amounts cannot be merged. Scenarios use one rate snapshot and distinguish forecast, assumption and unknown.
- Batch and cache existing free sources. Keep fixture results separate from live redacted evidence. Scope permissions and do not use the production project/account for isolated writes; stop rather than bypass coverage or add paid services.


## Coverage release measurements

Keep the denominator and evidence environment with each figure; do not merge different gates into a single percentage.

| Layer | Evidence counted | Not sufficient |
|---|---|---|
| Configuration | Active date-/geography-/mode-matched provider or published index entry | Generic city search, an official click-through, or an unset environment variable |
| Retrieval | Executed requests with valid responses, reported with attempted and planned counts | HTTP 200 with no usable rows; success from another date/location |
| Accuracy and completeness | Published source and independently checked items, separate from structural checks; note when there is no ground truth | Presence of coordinates, a provider ID, or a listing alone |
| Freshness | Retrieval time, source date/version and coverage of requested day (if available) | Build or deployment timestamp |
| Product use | Workflow observed through Agenda/Explore or My Plan/Pip/What If/stays with matching data scope | Local router tests used as proof of hosted availability; browser fixtures used as real-service evidence |

For road requests, preserve geographically matched existing engines first. An explicitly approved, no-overage shared road service may be used once on a definite coverage/no-route response, inside the original request timeout. Never retry via another provider after a timeout, quota, authentication or service error. Scheduled transit has no road-provider fallback and must preserve the operator's GTFS feed identity.
