# WanderWhiz change log

Record date, SHA/PR and affects/does not affect, acceptance evidence, limitations and deployment state for each material change. Existing evidence and operational records remain in docs. “Preview” is not “released.”

## Final Feature Freeze maintenance candidate — 29 December AEDT

- Unify the last product-stability work on PR #213 (starting `a48f2365`) and reuse the existing journey-lifecycle PR #211. Retain current live release and rollback, verified source labels, manual/AI planning, free-plan quota safeguards and existing UI identity.
- Track exact combined acceptance and open real-service gates in [the final checklist](docs/FINAL-FEATURE-FREEZE.md). The underlying PR passes are not proof of the integrated candidate or an official deployment.

## Maintenance candidate — exact route refusal, request resilience and defensive validation (25 December AEDT)

- Live 61e9b48 Singapore evidence: walking 5/6 genuine legs with one failed endpoint geometry; drive 400 no-nearby-edge unnecessarily activated account-wide cooldown. Scope only documented road rejection to exact mode/ordered waypoint cache, 120s; retain conservative debit, 2850 shared stop and global faults. A missing road remains unavailable, not an invented route. No extra real supplier calls.
- Reuse existing cache and bounded request layer to eliminate repeat city/category requests; optional Agenda nearby work starts when reached. Mock-matched 5→2 requests, P50/P95 warm 829/874→60/168ms, not online estimates. Core 72/72 observations and 66/66 targeted browser per separate performance candidate.
- Bounded typed Redis receipts, stricter explicit identifier filtering, lower denied-path Pip Lua overhead with unchanged optional activation, privacy notice linking existing local backup controls. Full shared-device isolation needs safe migration, not claimed fixed; production Firestore/active flags unverified. Integrated TypeScript, 955/955 unit/API, build and original size gate passed. CI required before release; no new service, fee, real vendor call or data deletion.

## Preview candidate — Beta 7 daily dual-currency spending guidance (25 December AEDT)

- Existing My Plan schedule footnote, draft itinerary day and saved Budget day summaries show a compact range from essential category targets and known estimates through the daily spend ceiling, excluding reserve. Both original budget currency and destination currency share one existing reference-rate snapshot; unavailable/older rates are labelled. No historical payment rewriting, new vendor, or AI call.
- Local 941/941 unit/service tests, TypeScript and build passed; targeted real Chromium synthetic/fixture tests 5/5 at 320, 390, 1280px. Owner requested a small note below each day's itinerary instead of a large card; schedule footer and date switching verified. Owner approved the compact placement; not released until exact formal CI passes. Reuse shared design primitives to retain the 60 KiB gzip CSS budget (local 61,420 bytes). Replace the outdated React fallback favicon with the existing WanderWhiz compass, plus an Apple touch icon. All three icon assets served exact local bytes and correct MIME types; no API calls.

## Released — Beta 7 scoped budget-driven planning (PR #195, 61e9b489, 25 December AEDT)

- Reuse the deterministic budget engine for pre-generation group/category/meal/day targets, explicit airfare/accommodation scope, reserve, party and requested must-do notes. Targets are guidance, not quoted local prices; model-origin estimates or price evidence remain untrusted. Reject impossible reserve before inference.
- Existing draft/saved budget and What If surfaces now share full-day and cumulative partial estimates, dated hotel nights counted once and linked expenses separated. Do not change actual ledger, original currency, route protection, provider or brand. Optional metadata validated and preserved in backups and cloud snapshots.
- Local 939/939 unit/service tests, TypeScript, API and Vite build passed; real local Chromium 2/2 (390px and 1280px, synthetic guest, no route/AI calls). Official exact CI: 939 unit, 741 browser pass, 8 conditional skips, 6 supplemental, 9 Firestore rules. One protected real Sydney 2-day AUD500 draft, OpenRouter timeout → Cloudflare valid in 2.868s; saved/refreshed and budget matched. Canonical production `dpl_2EDLgWy6zRAvqe9p3S6AxQePHAYD` / `61e9b489`, production isolated browser 2/2 and 5 HTTP smoke checks passed. No added fee or production model call.

## Released — Pip draft-only adaptive free-model routing (PR #194, 7c662169, 25 December AEDT)

- Production fac5f26 evidence: OpenRouter timed out; Cloudflare returned in 1.698 seconds, but the latest Melbourne draft was not valid. Earlier Kyoto fallback was valid. Limited samples do not justify an unconditional model change.
- Candidate: structured drafts share application validation before accepting a provider result. After two actual failed primary draft attempts in ten minutes and a validated Cloudflare draft, eligible requests on the same warm runtime may prefer Cloudflare for two minutes. Invalid backup resets preference; one sequential recovery attempt at most. Chat, tool-required and privacy-ineligible requests retain previous rules, no vendor calls added for deterministic tools, no new Redis usage or model/fee/credential changes. Exact official CI 932 unit, 739 browser pass, 8 conditional skips; protected preview real Melbourne request: one OpenRouter timeout and one valid Cloudflare backup (1.854s), guest draft review/save/reopen passed. Canonical READY `dpl_7S45cMruaZqLWBaMMkZ4n696RH1N` serves Main `7c662169`. No additional real production request or global coverage claim.
 
## Released — Beta 7 feature-freeze governance & hidden-risk fixes (PR #193, fac5f26, 25 December 2026 AEDT)

- Transit P1 Stage A: metadata-only lifecycle review and three-day early warning plan, existing scheduled workflow and offline Python; documented three actual transit failures, with Tokyo cold-start separately confirmed. Melbourne/Perth graph windows inferred from deployments and build policy; actual feed/graph service dates remain unknown. No new upstream calls, downloads, graph rebuild or automatic deployment. Stage B requires separate graph/resource authorization.
- Pip: preserve full draft and budget workflow; clear unsupported model-only price/provenance and unsupported guarantees, guide dated-event/current-price queries to attributed sources, reject confirmed false-action wording, retain user-entered/verified cost and historical records. No model/config changes.
- Guard linked trip/progress/stay conflicts, invalid historical civil date, unsupported explicit receipt currency and canonical ID collisions; fail closed without silent data reinterpretation. Proper minute-based event interval guard.
- 3D city detail close target and keyboard focus; approved globe and Home layout unchanged. Local regression evidence and formal CI to be verified on this exact candidate before publication. No new paid services.

## Released — Beta 7 targeted post-audit maintenance (PR #192, 1b1ad38, 25 December 2026 AEDT)

- Preserve longer travel transport notes in Pip draft review and saved itinerary editing with a shared bounded 400-character field, explicit overlength marker and existing data/consent rules. No provider, route or schema change.
- Correct historical release statuses and record the 25 December independent production inspection. Official PR and post-merge Main CI passed: 918 unit / 738 browser / 6 supplemental / 9 Firestore rule tests, 8 conditional browser skips; canonical release dpl_5gGewycej95Q7x6xqFr8BoqfrYTN READY verified. Current exact release uses the existing Production SHA authorization. No new live AI or road requests for the note-only patch.

## Released — Beta 7 production recovery (PR #191, 912c281, 24 December 2026 AEDT)

- Existing OpenRouter free model and Cloudflare Workers Free backup sequentially dispatched with bounded separate deadlines and cooldowns. Zero-price and explicit privacy eligibility guards retained; saveable structured draft required rather than treating invalid prose as success.
- Exact Vercel production `dpl_D6mQMK1fBGZqxrTN9t6H8xbR5z4C` verified with canonical alias on Main. Official CI 916 unit, 736 browser, 6 supplemental, 9 rules passed; 8 conditional browser skips. Real AI fallback and explicit guest review/save/reopen confirmed. Primary remains subject to provider latency.
- 25 December independent audit again verified canonical alias and real Kyoto fallback, two city/mode road samples and current source browser journeys; physical devices, all cities, vendor balances and fully distributed AI admission remain unverified.

## Released — Beta 7 final Events behavior (PR #190, 0488f33, 24 December 2026)

- Distinct limited/empty/timeout/outage/quota states, official local links and independent Holidays. No unsupported global coverage or made-up dated events. Keep existing authorized sources only; no Ticketmaster/SerpApi/AllEvents registration.

## Released — Beta 7 routing and spending P0 follow-up (PR #189, dd1868b, 24 December 2026)

- Use shared real road service with bounded retries and per-mode retention, preserve Geoapify account-wide stop line and partial results; real parallel Leaflet maps and explicit What If route verification preserved.
- Preserve future planned expenses and confirm actual payment independently; existing dual entry pathways. My Journeys uses approved dual-scene hero at top rather than duplicate bottom artwork.

## Released — Beta 7 global functional restoration (PR #188, bdd2a62, 24 December 2026)

- Restore Agenda category filter, city/holiday coverage clarity, stable Favorites map camera/grouping and Pip draft constraints, with historical capability preservation and targeted regression evidence.
- No new data provider or feature stack, no global coverage percentage extrapolation.

## Released — Beta 7 My Trip Fieldnotes V4 (PR #187, 1d31173, 24 December 2026)

- Sixteen existing My Trip views share travel-journal typography, brand colors and slimmer navigation; the active journey uses existing editorial artwork, while the original Meet Pip companion photo and caption stay.
- My Plan Day/Map use a larger real Leaflet canvas, expandable schedule and existing single route controls; actual routing, quota, endpoint verification and original saved plans are unchanged. Favorites/Overview/Find places show confirmed coordinates only with an independent list and honest missing-pin states.
- Financial views retain original-currency records, budgets, category allocation and explicit save/confirmation; use a ledger treatment with allocation meters. What If, Memories, account sync and Pip review keep previous operations. No new dependency/API/fee. Trip-specific styles share a deferred download; logic remains lazy.
- Complete regression and production verification are required; local synthetic test data do not establish live service or physical-device coverage.

## Released — Beta 7 product maturity and lifecycle (PR #186, 23 December 2026)

- Preserve the selected trip and local date through Explore and Pip without changing independent trips. Protect corrupted history, stale archive actions and same-revision/different-server-timestamp workspace resets.
- Automatic destination reference currency projection in manual and Pip draft planning; original budget and actual payment currencies remain unchanged. Structured category and daily spending targets with reviewed Money Saver, Balanced, Comfort and Custom preferences.
- Pip preserves planning context, explicit budget and duration; verified local trip facts, budget-related advice and the existing What If review are accessible without a model call. No unapproved execution or new AI provider.
- Correct route geometry continuity, invalid weather units and ranges, contradictory historical rate records, What If impact counts and narrow-screen text reflow. Retain shared limits, free-only services and prior visual design.
- Acceptance evidence, remaining limitations and deployment gates are documented in MASTER_TASK_LIST.md. No claim of 98% global coverage or physical device validation.

## Released — Beta 7 security hardening (PR #185, b1e695c, 23 December 2026)

- Bound public endpoints and provider responses, strengthen headers, privacy and input validation. Dependency and isolated auth/rules gates, not a claim of absolute security.

## Released — Beta 7 targeted accessibility and route verification (PR #184, bd96ff8, 23 December 2026)
 
- Retain approved designs; reflow shared tool navigation at narrow/large-text widths, keep maintenance words intact and stack artwork, show complete selected file names, and keep Pip actions reachable with a scrollable panel. Existing selectable 2D clock and real 3D rendering retained.
- Classify documented provider road-route rejections separately from local rate protection and daily allowance exhaustion. Keep conservative settlement and account-wide quota safeguards.
- Record controlled Paris evidence, emulator sync verification, and the omitted REST Countries inventory entry. No new paid services or feature expansion; the initial checks ran before the production release.
 
## Released — Beta 7 final global stabilisation (e04bade, 23 December 2026)

- Share bounded public city lookup and selected-city weather requests, prevent stale results and preserve independent trip locations. Improve regional holiday and event source completeness/identity checks without claiming global coverage.
- Preserve valid regional route legs and duplicate-pin behavior; ordinary builds never run historical metered commissioning tools. Keep shared quota and exact-ticket settlement safeguards.
- Protect daily expense and budget edits from stale cross-tab changes; explain free-model privacy limits. Update production and compatible build dependencies for security.
- Improve 200% text reflow, globe fallback and hidden-tab lifecycle; preserve existing product visuals and interaction.
- Candidate remains independent of Main/Production until final approval.

- Preserve v6 synchronous navigation semantics on patched React Router 7.18.8 after the full regression caught 10 navigation failures. All 26 affected local browser cases pass after the correction; fresh full CI required.

## Released — Beta 7 road routing availability recovery (PR #182, 44c9fb0, 23 December 2026)

- Keep the dedicated Free provider, one 2850 local estimated credit stop with 150-credit safety buffer, single in-flight reservation and no paid upgrade. Approved ordinary unknown road outcomes retain the full reserve plus an extra risk allowance and a bounded shared cooldown; generic HTTP 429 also uses finite cooldown rather than assuming the daily cap. Show an explicit allowance notice only on an insufficient shared budget, preserve independent valid cached and regional routes; strict configuration, cross-day and ledger uncertainty still require reconciliation.
- Distinguish temporary backup-route unavailability from missing geographical coverage. Never draw unverified geometry. The historical stopped ledger required an independently reviewed, explicit archived carry-forward migration; the approved migration was applied once on 23 December and validated with six-city Walk/Drive witnesses (12/12; extra Paris 0/2). Deployment cannot reset it.

## Released — Beta 7 Explore and Agenda editorial design (PR #181, 23 December 2026)

- Explore becomes a map-first city canvas with the existing five category filters, one place in focus, real selectable Leaflet markers and an accessible discovery directory. Preserve the existing photo, details, directions, bookmark, trip handoff, location, map-area search and full-screen flows.
- Agenda presents the same real calendar, event listings, filtering, source evidence and nearby-city services as a compact editorial calendar and selected-day directory; no new provider, dependency, synthetic event, price or route added. Existing free quota and private data protections remain unchanged.
- Production follows verified combined browser and CI checks. Fixture data validates interactions and layout, not current worldwide provider coverage.

## Released — Beta 7 city time atlas (PR #180, 23 December 2026)

- Replace independent city clock cards with a responsive 24-hour local-time timeline showing the device and only selected saved cities, with collision-aware desktop labels and a slim chronological mobile list. Retain real city search, locale, weather, saved-city actions and the interactive globe. Show verified country codes and keep city titles readable on one line.

## Unreleased — Beta 7 route and globe recovery

- Load the two existing immutable Earth textures through exact same-origin paths; preserve the accessible 2D map and indicate loading, timeout, WebGL or texture failure when retrying. No new assets or provider.
- Improve bounded multi-stop road response parsing, reserve enough existing deadline for the provider, prevent exact duplicate-stop dispatch, and report privacy-safe diagnostic categories. Quota ledger and stop thresholds unchanged; actual live routing remains paused pending independent billing reconciliation.

## Unreleased — Beta 7 Weather editorial polish

- Replace bulky daily tiles with one accessible seven-day temperature plot and contextual forecast narrative. Use selected-day weather for natural clothing and packing advice, with explicit unknown data and severe-weather precautions. Retain existing hero, search, navigation, data sources and quota protections.

## Unreleased — Beta 7 travel-date reminder

- Show a non-blocking reminder after the complete last travel date in the known destination timezone, with an accessible link to My Memories. No trip state changes, deletion, automatic archiving, sync or provider calls. Unknown timezones do not trigger a guessed reminder.

## Unreleased — Beta 7 Parallel Journey experience and World Clock recovery

- Compare an original day with one alternative in the existing What If workspace using a shared-scale saved-location overview, responsive side switcher, local budget/time/weather rules, walking tolerance, activity changes and clearly labelled estimates.
- Route checking is explicit, uses the existing bounded cache and shared quota protection; no new provider, dependency, basemap request, or AI call while adjusting parameters. The overview is not a street map; full scenario map and apply/undo remain in the existing workflow.
- Preserve fixed, paid, booked, started and completed stops; local comparison is read-only. Open the full scenario and review settings before applying, with existing undo guard.
- Restore the default interactive 3D Earth on WebGL2-capable devices regardless of reduced-motion preferences or low reported memory. Lower render density adaptively; disable automatic motion when requested, preserve manual gestures and offer retry after genuine renderer or texture failure. GPU cleanup and 2D fallback remain.
- Release after verification; synthetic route evidence is not a claim of newly verified live provider coverage. Browser-engine/mobile-emulation checks are not physical iPhone acceptance.

## Unreleased — Beta 7 final closure candidate

- Lazy-load tool routes and map resources; cancel hidden obsolete map/What If work and coalesce identical in-flight weather requests.
- Validate real road and transit data before display, preserve the route quota ledger, and reject a stale cross-tab spending insertion when capacity is reached.
- Update Ticket Fairy pagination completeness, API attribution and environment examples; add the provider lifecycle and maintenance records.
- Update Firebase within its existing major version to address older authentication and transitive security issues; remaining dependency advisories require review, not a claim of complete remediation.
- Add boundary/regression coverage without changing the confirmed page designs or adding services. Release remains pending final acceptance.

## Released — Beta 7 · 22 December 2026

Production revision: `d79d2f38e6d9d484894b90f301e868960ec9b135` (maintenance and interactive 3D Earth). The canonical production domain was verified after release. This is still Beta 7; it is not a claim that the entire product has reached Release Candidate quality.

- Added interactive optional World Clock globe with day/night texture mapping, known-city selection, accessible 2D fallback and reduced motion behavior. NASA images are historical illustrations, not a live camera.
- Consolidated travel UI and maintainability while protecting existing My Trip, What If, maps, spending, account and Explore workflows.
- Moved sixteen approved decorative photographs to versioned public Firebase Hosting references; preserved critical same-origin artwork, verified hashes and neutral failure states.
- Retained free-provider and account boundaries. No new paid tier or unrestricted API authorization was introduced by this release.
- The pre-release integration record in `MASTER_TASK_LIST.md` contains exact local test results and known limitations. Local/browser simulations are not equivalent to genuine cross-device or production-provider acceptance. Keep earlier releases and immutable artwork for rollback.

## Historical unreleased plan — unified remediation

- Treat stable main and its production alias as separate cross-checked baselines. Keep prior production behavior protected; no deployment or promotion is authorized.
- Add and agree on one durable cross-product requirements, protected-capability, design, data and acceptance entry point.
- Reconcile quality-integration #157 and main-based My Trip #158 in the isolated candidate; the input branch checks do not count as combined evidence. Explore and stays work is separate until tested and integrated. What If and hosted provider limitations remain open; check the acceptance dossier before publishing any summary.
