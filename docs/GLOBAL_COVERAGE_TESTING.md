# Global coverage audit

WanderWhiz has a repeatable sampling mechanism, not a claim of worldwide data coverage. Each round is 20 cities:

| Lane | Share | Purpose |
| --- | ---: | --- |
| Fixed regression | 6 / 20 | Bangkok, Kupang, Oaxaca, Perth, Tallinn and Tokyo retain practical smoke checks. Existing exact historical browser/holiday fixtures and official event claims are separate and unchanged; a rotating query date is not an exact regression replacement. |
| Rotating discovery | 10 / 20 | One fresh choice per continent then four balanced choices. Identical seed, anchor date, catalogue and history reproduce the cases. Prefer countries not yet in the current cohort, then least recently sampled cities, then novel descriptors. |
| Boundary / weak coverage | 4 / 20 | Rotate tagged cases and retain explicit browser scenarios for homonyms, non-Latin scripts, cross-border/offset differences, remote islands, polar cities and a known routing gap. |

The finite, curated catalogue is not a probability sample of every city: city centers are approximate smoke-test coordinates, not venue proof. Settlement/kind, broad advanced/emerging grouping, language and rail are selection descriptors rather than development, visitor, language or transport rankings; they do not feed product logic. Expected local zones use IANA identifiers and a currency code is a check expectation, not a constraint on travelers. Add new countries and metros only in the audit catalogue, without branching production on its city IDs. Expand the pool as reviewed misses are discovered.

## Run and replay

```sh
python -B -m unittest discover -s scripts/global-coverage -p 'test_*.py'
python -B scripts/global-coverage/sample.py --date 2026-12-16 --seed 2026-W51 --output /tmp/ww-manifest.json
python -B scripts/global-coverage/probe.py --manifest /tmp/ww-manifest.json --output /tmp/ww-coverage.json
```

The existing **Holiday coverage audit** GitHub Actions workflow keeps its official-source and old live Agenda checks. A companion job adds the same Python offline/replay checks and rotates cohorts on the existing schedule without adding any public API requests. For a small real-data check, run that workflow on the default branch with `global_live` checked. This new probe uses exact fixed public origins, no credentials, no network retries, a maximum of twelve requests total and one shared FX quote. After a host's 429 the remaining calls to that host are skipped. It touches only public queries: one route compute is read-only even though the gateway uses POST. It never generates a live Pip request or writes app records. Local runs without `--live` are offline. API 503 is inconclusive, not automatically quota exhaustion.

The workflow artifact includes the manifest, prior selection inputs, aggregate dashboard, per-city report, and rolling selection/results ledger. Runs on the default branch pull the latest eligible completed default-branch artifact and carry forward up to 104 rounds; each artifact has 90-day retention. For longer continuity across inactive quarters, download and retain the ledger separately and supply it with `--history history.json`; no paid store or write token is required. The hashes identify inputs, the artifact preserves prior ledger for replay, and the commit identifies the catalogue and runner. Rerun with `--date`, `--seed` and `--history selection-history.json`. The catalogue and first reviewed evidence are versioned in Git. Current artifacts are flat; the restore step also accepts the original nested archive layout without resetting prior history.

## Verify results, not just HTTP status

The report denominator for each feature is only the city–feature pairs actually checked. This does not support an extrapolated worldwide percentage. Atlas descriptors and offline validations never count as live successes. Forecasts are not observations, a rate snapshot is not a provider quote at checkout, the gateway manifest does not prove a route can be found, and a street-network response is not a route independently audited for navigation.

* **Explore / Food / Things to Do:** sampled names, source and coordinates within requested radius. For known-positive and category correctness, check an official venue/geographic source; verify opening status only when supported. The jobs vary map category/radius and keep the product's fixed Food radius.
* **Events / public holidays:** check returned date scope and source list, then compare a curated date and place with a dated government or organizer listing. Do not infer that festivities or holidays don't exist because the connected sources are empty. Sparse recurrence claims and exact official fixtures stay in the existing audit.
* **Weather / Currency:** sample the same source families as WanderWhiz, check requested local date and numeric values or snapshot freshness and pair. These are provider-level smoke checks, not app UI validation.
* **Real routes:** only use reviewed known endpoint pairs where available. Confirm street-network geometry and elapsed duration for road modes; check transit mode, dated timetable and provenance separately. Compare distance when a trusted network distance is exposed; do not derive distance from a straight line. Coverage, working sample and proximity are different.
* **World Clock, Pip, My Trip:** manual/sample-guided browser path initially. In World Clock compare city, offset and local date near midnight against an independent timezone source, including fractional offsets. Use a disposable browser profile with seeded guests for manual and stubbed Pip draft/save/failure, trip switching and currency linkage; model quota or provider checks require a separately controlled live run. Never write real user trip data. The runner marks these as not attempted unlike offline fixture passes. The bounded Walk Less scenario exists, but this probe does not exercise it; record it as not attempted here. Reuse the separate verified-route browser acceptance once the hosted manifest is usable.
* **Dashboard:** append the optional report to `node scripts/data-quality-dashboard.mts "Global sample" YYYY-MM-DD catalogue.jsonl operations.jsonl coverage.json`. It shows the observed outcomes and attempted pairs rather than declaring cities or features covered.

Outcomes differentiate checked scope, source-limited empty, partial source, stale fallback, provider truncation, limited scope, single-source returned/empty, explicit regional noncoverage, rate limit, network failure, unavailable/HTTP service error, stale data, invalid shape/scope, and not attempted. Use independently confirmed *known missing* only for dated official examples. In the reviewed first sample, the app returned no listings for Montevideo and Porto while dated municipal listings establish one example in each; see `scripts/global-coverage/seed-evidence.json`. These examples justify source-discovery investigation, not city-specific production exceptions.

### Six-continent road/transit gap baseline (2026-12-16)

[E8 live route-mode matrix](data-audits/2026-12-16-route-modes.json) is a targeted baseline
against the stable public route endpoint, separate from the 30/50/20 rotation. One
synthetic public point pair and one local departure time per city are exercised by mode.
A provider's successful reply is not a city-wide topology, transit freshness, browser,
or What If acceptance result. An explicit `not_covered` with no matching manifest
entry is missing provider registration for this sample, not proof that roads or
transit do not exist. A matching entry that returns `unavailable` must be investigated
as a service/connection or provider-data problem, not counted as a coverage gap.

Auckland's [operator feed and license](https://at.govt.nz/about-us/at-data-sources) were
checked separately. It is an input candidate, not an enabled route provider. Other
source candidates to review include [Helsinki HSL](https://www.hsl.fi/en/hsl/open-data),
[Québec RTC](https://donneesquebec.ca/recherche/dataset/rtc-gtfs-arrets-et-les-parcours),
[Mexico City](https://www.datos.cdmx.gob.mx/es_AR/dataset/gtfs) and
[Santiago DTPM](https://www.dtpm.cl/index.php/gtfs-vigente). Source discovery does
not prove legal or date-valid ingestion; validate each before enabling transit.

### Multi-stop road and dated Events evidence

The same 30/50/20 manifest now produces offline `multistop-plan.json` and
`multistop-report.json` artifacts. The starter anchor register reuses existing
public smoke-test coordinates. Add reviewed journeys to cover unrepresented
samples; missing anchors are **untested**, not missing roads. For a selected
trip/mode, exercise each ordered pair in the existing route gateway, then pass
the collected evidence to `multistop.py --evidence`. The evidence object must
carry the exported `plan_hash`, `environment` (preview/production/loopback/fixture),
`build`, `checked_at` and `observations`. Each observation identifies the
`case_key`, zero-based `leg` and either a classified request failure or
`status: "response"` and the captured JSON `body`. The script has no request
function. Complete geometry requires every ordered leg to pass the existing
geometry/mode/local-time checks; all travel times are requested at 09:00,
not timed as a full day. Complete geography in this report does not prove graph
completeness, independent accuracy, browser rendering, or public transport.

To compare actual Agenda query evidence independently of its configuration
inventory, supply the dated `scripts/global-coverage/seed-evidence.json` via
`unified_coverage_report.py --events-observed`. Nonempty queries divide by
successful responses, and distinct countries are listed as sample counts, not
a geographic coverage estimate. Optional `listing_reviews` entries give
`id`, `country`, `date`, `listing_id`, `authority_url`, and `outcome`
(`confirmed` or `mismatch`). Only reviewed returned listings count in this
separate accuracy ratio. Known omissions and unreviewed results are not swept
into the accuracy denominator.
