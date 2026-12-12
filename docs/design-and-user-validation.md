# WanderWhiz design and validation checklist

## UI foundations

Keep the three My Trip destinations parallel: **Plans** for dates, schedule and map; **My favorites** for saved places; **Budget & spending** for estimates and actual expenses. A trip link can carry the trip and date to the budget screen. It should never change a previous record's currency or make budgeting a condition of arranging a trip.

- **Colour:** Use the existing custom properties in `src/wander.css`: ink `--ww-ink`, primary action `--ww-teal`, page background `--ww-cream`, panel `--ww-white`, border `--ww-line`, supporting text `--ww-muted`. Coral and sun are accents, not the only indication of a selection/error or substitutes for supporting text. Reserve red for errors/destructive intent.
- **Type and layout:** Keep the system font stack; one page title, then section headings. The shared shell caps the readable layout at 1,240 px. Use the existing `.ww-page`, `.ww-shell`, `.ww-heading` and `.ww-panel` for pages instead of progressively adding near-identical variants. Preserve page gutters and vertical flow; allow individual deep content (e.g. a map or forecast rail) to scroll without making the page scroll sideways.
- **Actions:** Offer one obvious primary action per task/panel, a named secondary action, and clearly distinguish destructive actions. Say what the action does and what it affects. Use real buttons for actions and links for destinations. Keep tappable navigation controls at least 44 × 44 CSS pixels.
- **Keyboard and focus:** The first focus stop is “Skip to main content”; it targets the real main landmark. The mobile menu exposes whether it is expanded, closes with Escape and returns focus to its toggle, and hands focus to the destination landmark when a link is activated with the keyboard. Do not hide focused controls or rely on the brand/accent colour as the only active state. Use a visible focus ring; where the surface is dark, use a light ring. Never make essential UI depend on animation.
- **Reuse already in the repo:** `LocationRecovery` for location permission fallback and manual city entry; shared CSS shell and panels for ordinary page structure; inline status and errors next to the control that caused them. Apply these conventions when touching a module rather than restyling every module at once.

## Waiting, error and save patterns

| State | Pattern | Example |
| --- | --- | --- |
| Working | Keep the layout stable; make the waiting text visible beside the initiating control with `role="status"` and set `aria-busy` for the region updating. Disable only the duplicate submission. If there is an indicator, also provide text and respect reduced motion. | “Finding places near Osaka…” |
| Can't finish | Keep any draft and displayed data. State what failed, whether anything was saved, and a way forward. Use an alert for a newly failed save, not as a badge on every initial render. | “Couldn’t find this place right now. The stop is still in your plan.” |
| Saved | Confirm beside the initiating control, not at a distant page header. Verify the saved value survives reload before calling the flow complete. | “Travel notes saved.” |
| Empty | Say what belongs on this screen, then provide one labeled next step. No unlabelled button, no dummy content. | “No saved places near Osaka.” / “Explore Osaka” |

This is a baseline, not a completed design system. A full rollout still needs to replace independent modules’ loading/error visuals with shared components, check actual devices and assistive technologies, and review remaining content contrasts, dialogs, focus order and text zoom.

## First-use test script (moderated; no implementation hints)

Use a browser profile with no saved WanderWhiz data and no signed-in personal account. Run first with a phone layout and once with desktop/keyboard. Using Osaka rather than the participant’s home location makes a bad destination assumption visible. Ask permission before recording or taking identifying notes.

1. **Plan before departure:** “You’re in Melbourne today. Make a two-day trip to Osaka for a weekend, but you don’t know the budget yet.” Observe whether the person can start, skip an estimate, save, and tell where the trip went. If Pip is unavailable, ask “What would you do next?” rather than pointing them to the manual entry.
2. **Explore to the right day:** “Find a museum, save it, and put it on day two. Make it your second stop, then reload.” Check whether the person can return from Explore to the same trip/day and reconcile the schedule and map numbers. Include a previously known stop with a missing exact address in one run; a search failure should not prevent saving names or arranging the day.
3. **Separate Favorites from a trip:** “Remove the museum from this day, but keep it in case you go another time.” Check if it remains in Favorites. Then ask the participant to find another existing saved trip and make a new trip without deleting anything. Use test fixtures, not personal records.
4. **Budget and two currencies:** “On the 12th you buy lunch in Melbourne in AUD and dinner in Bali in IDR. Record both in the same day, then tell me what you spent and what was only estimated.” Use a trip with both destinations that day; check that the prompt makes them choose per expense, closing it cannot accidentally save, the two original currencies stay intact, and yesterday’s ledger remains unchanged.
5. **Travel after the plan:** “You visited one of yesterday’s stops and missed another. Show me what you would record; then plan a return to a place you liked.” Run once this lifecycle feature is present in the build. Record if the participant thinks planned and visited are the same, or thinks returning is forbidden.

For each task record only pass without help / pass after a hint / blocked, elapsed time, first wrong turn, and the participant’s non-identifying explanation of where they expected to go. Use 3–5 consenting first-time users as an initial qualitative check, then run returning-user and keyboard accessibility checks separately. Suggested starting release criterion: at least 4 of 5 complete each core task unassisted; any data loss, wrong-date/currency save, or unrecoverable keyboard path blocks the affected feature. Small pilots identify problems, not statistically reliable conversion rates.

## Long-term measurement (proposal; no tracking enabled)

Start with the opt-in study notes and deterministic browser checks. Only add anonymous production measurement after the owner approves the purpose and schema, and users have a clear notice and a genuine opt-in/opt-out before events are collected. Use counts and duration buckets; no persistent cross-session identifier, third-party tracking cookie, location/city, travel dates, IP in analytics storage, prompts, trip names, receipts, budgets, raw error text or exact payments. If computing funnels, accumulate progress in memory during a single session and emit aggregate step counts; discard the client state when the session ends. Separately review what hosting access logs may retain; do not describe those logs as analytics or anonymous.

| Question | Proposed signals | Metric |
| --- | --- | --- |
| Can someone make a plan? | `plan_started`, `plan_saved`, `plan_save_failed` from an allowlist; distinguish manual/Pip path without recording text. | First-plan completion per started session; failure rate by path. |
| Can they use a saved place? | `favorite_saved`, `add_stop_from_favorite_completed`; separate search empty vs temporary search failure. | Share of initiated add-from-favorites tasks completed; failed searches vs empty results. |
| Is Pip making users wait? | First-visible-response and completion duration buckets, finite result types: success, timeout, limit, no match, or fallback. | 50th/95th percentile buckets and proportion of timeouts/fallbacks. |
| Does budgeting stop wrong-currency saves? | `currency_choice_shown`, `currency_choice_cancelled`, `expense_saved`, `expense_save_failed`; boolean multi-currency scenario only if needed, never currency or amount. | Choice-to-save rate; cancellation and save errors; treat correctness as a browser-test and pilot observation, not an analytics inference. |

Set expected latency only against measured baselines. Keep raw pilot notes briefly (e.g. 30 days), retain only aggregates after review, and suppress small breakdowns. Do not begin recruiting, contact participants, or put these events into production from this checklist.
