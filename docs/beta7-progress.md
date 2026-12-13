# Beta 7 development evidence

Version: 0.2.0-beta.7 on `beta-7-quality-intelligence` only. Production and main remain on Beta 6. No new paid services, credentials, automatic private upload, or hosted settings.

| Stage | Implemented and checked | Not yet accepted |
| --- | --- | --- |
| P0 | Main-aligned Beta 6 starting point; release and rollback gates documented. Focused regression covered local data, weather outage, and replay of the existing guest-to-archive flow. | Full release matrix on final Beta 7 head, Firefox/WebKit, live two-device test with isolated users, and controlled production Pip failover. Local Firebase emulator rerun was blocked when the emulator binary could not be downloaded; no real accounts used. |
| P1 | Shared bounded in-process catalogue cache coalesces requests and marks stale/partial data instead of overwriting last good data. Existing catalogue adapters feed an operator-only quality probe and an offline dashboard. Explore and Events distinguish previously checked listings when live providers fail. | Multi-city and repeated-window coverage, provider freshness when sources do not publish timestamps, authenticated hosted dashboard and historical sampling. No background collection is enabled. |
| P2 | The existing saved itinerary offers an optional **Check this day’s plan**. It distinguishes confirmed conflicts and overspend, possible rain risk, and missing evidence; gives reasons and options. Works with Pip unavailable. Forecast check is explicit and only sends the destination city’s public coordinates. No writes. | AI-generated explanations or full-day optimization, reliable route times, verified opening hours, and any preview/confirm proposal workflow beyond the existing single-stop editor. |
| P3 | Extended the existing archive with same-currency budget comparisons, expense groups by category, confirmed visits and device-only text export. Export omits private notes unless explicitly selected. | Richer map and daily chart export; no separate persistent snapshot or cloud report. Legacy zero budgets without metadata are shown as unset. |
| P4 | Existing app navigation and brand retained; desktop and narrow Chromium scenarios checked for the changed screens. The private dashboard also passed a mobile/desktop offline smoke test. | Wider real-user and accessibility review, cross-browser/device coverage and performance measurements. |

## Verified on this increment

- TypeScript application/browser checks and Vite build. Unit/API: 294 passed. Focused Chromium verification: six scenarios passed, including cached results accompanied by a warning, decision review without AI or writes at 390/1280, archive export privacy on desktop/mobile, and the existing guest-to-archive route. Separate dashboard smoke: 390/1280, keyboard-focusable table, no external requests.
- One operator-initiated Melbourne public probe at 13:33 UTC on 13 December 2026, event window 14–16 December Melbourne time: Explore returned 5 structurally complete published guide entries, no duplicate candidates in this small sample, 22.069 s elapsed; Events was unavailable after 4.523 s. This is a single acquisition, not production telemetry, geographical coverage or a measure of overall reliability. No fixture values are presented as operating data.
- Do not merge or release until the outstanding acceptance checks are agreed and pass.
