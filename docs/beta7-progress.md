# Beta 7 development evidence

Version: 0.2.0-beta.7 on `beta-7-quality-intelligence` only. Production and main remain on Beta 6. No new paid services, credentials, automatic private upload, or hosted settings.

| Stage | Implemented and checked | Not yet accepted |
| --- | --- | --- |
| P0 | Main-aligned Beta 6 starting point; release and rollback gates documented. Focused regression covered local data, weather outage, and replay of the existing guest-to-archive flow. | Firefox/WebKit, live two-device test with isolated users, and controlled production Pip failover. Local Firestore rules passed in the follow-up below; no real accounts used. |
| P1 | Shared bounded in-process catalogue cache coalesces requests and marks stale/partial data instead of overwriting last good data. Existing catalogue adapters feed an operator-only quality probe and an offline dashboard. Explore and Events distinguish previously checked listings when live providers fail. | Repeatable multi-city coverage and sampling across time windows, provider freshness when sources do not publish timestamps, authenticated hosted dashboard and historical sampling. No background collection is enabled. |
| P2 | The existing saved itinerary offers an optional **Check this day’s plan**. It distinguishes confirmed conflicts and overspend, possible rain risk, and missing evidence; gives reasons and options. The [Open-Meteo forecast](https://open-meteo.com/en/docs) evidence reports the peak hourly precipitation probability, not the probability for a full day or specific stop. Works with Pip unavailable. Forecast check is explicit and only sends the destination city’s public coordinates. No writes. | AI-generated explanations or full-day optimization, reliable route times, verified opening hours, and any preview/confirm proposal workflow beyond the existing single-stop editor. |
| P3 | Extended the existing archive with same-currency budget comparisons, expenses grouped by category and actual payment date, confirmed visits and device-only text export. Mixed-currency comparisons are labelled as partial, and never estimate the total trip balance. Export omits private notes unless explicitly selected. | Richer map and chart export; no separate persistent snapshot or cloud report. Legacy zero budgets without metadata are shown as unset. |
| P4 | Existing app navigation and brand retained; desktop and narrow Chromium scenarios checked for the changed screens. The private dashboard also passed a mobile/desktop offline smoke test. | Wider real-user and accessibility review, cross-browser/device coverage and performance measurements. |

## Verified on this increment

- TypeScript application/browser checks and Vite build. Unit/API: 294 passed. Focused Chromium verification: six scenarios passed, including cached results accompanied by a warning, decision review without AI or writes at 390/1280, archive export privacy on desktop/mobile, and the existing guest-to-archive route. Separate dashboard smoke: 390/1280, keyboard-focusable table, no external requests.
- One operator-initiated Melbourne public probe at 13:33 UTC on 13 December 2026, event window 14–16 December Melbourne time: Explore returned 5 structurally complete published guide entries, no duplicate candidates in this small sample, 22.069 s elapsed; Events was unavailable after 4.523 s. This is a single acquisition, not production telemetry, geographical coverage or a measure of overall reliability. No fixture values are presented as operating data.
- Do not merge or release until the outstanding acceptance checks are agreed and pass.

## Private follow-up: clearer weather and budget evidence

- Trip review now labels the provider’s figure as the peak hourly precipitation chance, separate from the weather at a specific stop time.
- Archived reports and text export group linked payments by their recorded date and original currency, including advance purchases. A mixed-currency budget comparison labels an apparent surplus as a difference before other currencies, not a total remaining balance. A same-currency overage still counts even before converting other expenses.
- Operator-initiated Tokyo sample at 13:47 UTC, 13 December 2026 (Tokyo event window 13–15 December): Explore returned 60 entries in 29.417 s, of which 58 met the structural checks and 2 had missing or unrecognized attribution. Events returned a partial response after 4.520 s with no verified entries in that response; this is not evidence of zero events. These are point observations, not production success rates or geographic coverage.
- Follow-up verification: TypeScript app and browser-test checks, 296 unit/API tests, production-mode local build, credential-canary check, artifact size budgets, 9 focused Chromium checks, 223 cases in the full local Chromium regression, and 5 Firestore rules tests with synthetic accounts all passed. The Firestore result verifies local rules, not live sync.
- The separate two-profile Chromium transfer test also passed against local Firebase Auth and Firestore: backup refresh, non-destructive legacy copy, stale-conflict protection, opt-in workspace updates, and account deletion without losing local records. The revised test accepts either valid signed-out screen on the deep link and also verifies the deleted synthetic account can no longer sign in. No real device, hosted account, or production endpoint was involved.
- Firefox and WebKit remain unverified in this environment (Firefox headless start timed out; WebKit's available build lacked required system libraries). The next gates are those browser checks, a protected isolated hosted sync check, and verified provider failover. Do not change production to obtain test evidence.

## Preview feedback: Pip after switching trips

- Reproduced on a narrow viewport with two saved plans: the selected itinerary had a manual “Make a trip” link but no new-trip Pip entry. A country-only destination also silently hid the existing-trip Pip drafting controls.
- The itinerary now offers **Ask Pip to plan a new trip** separately from **Draft with Pip**, which fills only the current trip. If city evidence is missing, selecting a city is explicit; there is no device-location fallback. Nothing is added before preview and confirmation.
- The regression switches from a saved Melbourne trip to a second, country-only China trip, opens Pip’s new-trip questions without saving, confirms Dalian for the second trip, and verifies that only the second itinerary changes after accepting the draft.

## Follow-up on the first and second trip on phones

- Put **Draft with Pip** directly under the trip title instead of below the calendar or map. It opens a trip-specific dialog, independent of the floating mascot. If the destination needs a city, confirming one opens the draft dialog directly. A past-only itinerary explains the date constraint before trying to fetch places.
- **Ask Pip to plan a new trip** on a saved itinerary now opens a separate in-page questionnaire. It does not depend on the floating chat or a live model and keeps the device limit. Existing trips are not changed by opening either planner.
- Local preview storage is origin-specific. A new immutable deployment URL is not the same device-storage space as the previous URL. Keep using the stable branch preview, and do not clear old site data. No automatic migration or writes to production are performed. Keep archived plans readable without enabling edits or automatic drafts.
- Before sending another preview for review, independently walk through two distinct trips at phone size, under the same preview URL, and verify tap, dialog, review, confirm, and re-open. Record any remaining issues separately from pass results.

## Independent Beta 7 review

An independent reviewer walked from the Beta 6 baseline through P0–P4 and exercised both saved trips with touch-sized Chromium at 320×667 and 390×667, without saving or replacing any fixture trip. Findings corrected before the next preview: blocked time ranges in Pip drafts (preview and save); partial Events counts; unreadable saved trips being misrepresented as no trips; and private notes being included by default in the shared report builder. The reviewer rechecked the fixes using synthetic trips. The current increment passed TypeScript/build, 297 unit/API tests, 8 focused Chromium tests, 3 focused local WebKit-engine tests, and an isolated Chromium retest of the floating launcher. Local WebKit touch testing is not verification on Rita’s physical iPhone. This is only a protected preview, not approval for production.

## PR #119: acceptance-driven pass

The draft [QA PR #119](https://github.com/Tracy-maker/wander/pull/119) points from the Beta 7 branch to main for testing only. No merge, production promotion, paid service, or automatic upload is authorized.

### P0: Pip across first, second and later trips

- Reproduce: open My Trip with three saved fixtures in distinct cities; open the first, switch to the second and third, and verify the heading and preview stay scoped to the active trip. To reproduce an apparent dead button, start a mocked slow Pip chat, minimize it, and then press Ask Pip to plan in My Trip. Previously the guided start silently returned while a chat request was pending.
- Fix: selecting the explicit planning entry stops a pending chat safely and preserves the abandoned question; it opens new-trip questions instead of altering the selected trip. New-trip questions can now generate a reviewable city-specific stop draft before saving. A provider outage with no known places leaves existing plans untouched and offers retry or manual planning. Partial results remain explicitly partial.
- Acceptance: tap start in each trip; verify correct city; induce failure, retry, cancel after seeing a proposal and prove the stored list is unchanged; generate again and confirm only the targeted trip changes. In new-trip planning, adding stops changes the draft in memory only; cancelling does not create a saved trip. These flows use controlled provider fixtures, not live model availability.

### P1: from a finding to a reviewed adjustment

- Reproduce with two saved overlapping stops. In **Check this day’s plan**, choose an editable stop and a non-overlapping time; verify the preview shows the old and new window, keeps duration and all other records, and writes only when confirmed.
- Cancel, change the day from another tab, re-open an archived plan and mark a stop visited in separate fixtures. Stale drafts, past dates, visited stops and dated events cannot be changed by this action. Rule-based checks and the time fix do not need the AI; ordinary manual editing remains available. Budget links preserve trip/date context. Routing and opening hours are not verified; weather alternatives are advice, not automatic substitutions.

### P2: catalogue truthfulness and retry

- Reproduce from mobile Events in Rome: return partial results, then a provider failure, then a healthy response. **Retry listings** preserves still-useful listings for that city/month and does not turn missing coverage into zero events. Switching to Tokyo discards the old city’s records. Events identify the source and retain venue coordinates only where the existing provider adapter validates them.
- Local UI also covered Explore/Food city continuity, filters, and Weather location permission/manual flow. Provider response fixtures are not live reliability measurements. A real one-off Rome probe (13 Dec 19:09 UTC, Events window 13–15 Dec local time) yielded 10 Explore records with valid in-radius coordinates but no recognized item attribution, 30 OpenStreetMap Food records with valid in-radius coordinates, and no verified Events records. Melbourne and Tokyo snapshots were checked separately. The dashboard is a local aggregate snapshot, not ongoing telemetry, and a single observation does not produce a reliability percentage.

### P3: archive report and local export

- Reproduce by recording a visit and expenses in different currencies, adding a daily note, and archiving. The report adds per-currency daily bars and a local location schematic for confirmed visits only when the saved stop and place IDs still match an eligible pin. Unmatched visits stay in the list; there is no historical GPS, route, or FX inference.
- TXT stays available and a self-contained HTML export works offline (no network requests in the test). Both default to excluding notes; opting in treats the note as plain text, not HTML. No new data store or automatic upload.

### P4: regression gates and version boundaries

- Draft PR #119 at the previous base f721619 passed GitHub's exact-head checks: 297 unit/API, 226 Chromium browser cases across the existing travel workflows, Firefox and WebKit location matrix, and 5 Firestore rule tests. This does not transfer automatically to a new head.
- This combined increment must run the same checks on its own head. Keep synthetic browser data, local emulator evidence, and isolated hosted evidence separate. Physical iPhone Safari, hosted real-device backup/restore, and controlled real provider failover are release gates unless separately verified. Existing traveler records are not available in the test harness. Use the same Beta 7 preview hostname to preserve preview-local records. Do not merge or promote.

The Rome attribution check exposed a source-normalization gap. The adapters now retain the actual upstream source when known (Wikipedia, Wikivoyage, or OpenStreetMap); an unrecognized source remains unknown rather than being inferred. Response completeness still varies by provider, location and date.

- Follow-up anonymous Rome sample after the provenance fix (19:12 UTC, same date window): 10 Explore records, now 10 with known Wikipedia attribution; Food returned 30 OpenStreetMap records; Events still had no verified listings from the connected sources in that check. Tokyo’s public weather adapter returned a seven-day forecast; the separate Rome request timed out.
- First consolidated CI attempt flagged a missing optional attribution field in the shared TypeScript guide-place contract. The field is now declared; exact-head CI must rerun. This is a data-contract correction, not a change to the provider’s returned content.

Local regression of the consolidated UI before the final provider-attribution contract patch: 233 Chromium cases passed. Focused local WebKit also passed the three Pip journey cases plus both archive/export viewport cases, with separate successful time-repair and Events retry checks. The local Firestore rules (5 cases) and two-profile backup/copy/restore/erasure flow passed using synthetic accounts. After the last attribution contract correction, TypeScript and 12 direct city-guide/catalogue cases passed. GitHub exact-head status is tracked on PR #119; older results do not sign off its latest head.

Exact-head CI at `3a1d8db` ran 306/306 unit/API and 5/5 Firestore cases. Chromium ran 233 cases: 232 passed, and the 390px home hero test timed out waiting for the CSS background’s Resource Timing entry. The same test had been intermittent in a previous local run. In this follow-up, the identical WebP is loaded by an eager decorative image behind the unchanged gradient and text. The regression now checks a single actual successful response, successful image decode, unchanged two actions, and the existing byte budget. No timing limit was relaxed. Re-run the complete CI on this corrected head before declaring the automation green.

### Beta 7 UI/UX review follow-up

Five independent AI reviews covered first-use guidance, narrow mobile, Pip across saved trips, My Trip and spending, and keyboard/map accessibility. Baseline: `9d3bd48`. Browser checks used synthetic trips and available preview/local browser sessions, not a physical iPhone or live AI provider credentials.

- On 320×568, the current-trip Pip draft button was at or below the fold. On 390×844, tapping the floating mascot over Next day could open Pip and also advance the day. Place the assistant inline on the mobile trip detail and keep the native click targeted at the floating button elsewhere. Keep the green/cream styling and desktop calendar/sidebar.
- Guide first-time users straight to Explore, with a map-to-results jump and a way to open the selected day directly in map mode. Keep the original two home hero links and the island trail.
- Guided planning starts at the visible question; optional chat is behind an explicit control. Cancel returns keyboard focus, route changes can focus the new heading, and map pins expose the place as well as its number.
- Switch trips near the trip title on narrow displays. Make the first action in the plan easier to reach, show which calendar day is selected and offer an explicit jump. Distinguish expense entry from day notes without changing storage.
- Preview branch only: no release, no storage migration, and no claims about physical iPhone behavior or live AI failover.
