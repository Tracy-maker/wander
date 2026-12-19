# My Trip stable main capability crosswalk

Baseline: `47a441dec15d382ec2380bd5b59d336269e52435`. Compare against this commit and the verified stable public deployment, not against a partial What If preview. The table documents existing ownership, the target surface, and the behavior the rewrite has to prove. A source file being present is not a pass.

## Routes and storage boundaries

- Preserve `/trip`, `/trip/draft/:id`, and `/trip/pip/:id`, existing hashes, and valid day deep links. Preserve date, trip ID, and unsaved edits across workspace views without automatically saving or opening a different trip.
- The top level has My Journeys, My Favorites, Daily Spending, and My Account / Sync. The trip level has Overview, My Plan, What If, My Spending, and My Memories. Only the active trip view mounts its main content and calls its relevant providers. Use a stable workspace navigation, not scroll anchors between views.
- Daily Spending remains useful without trips. My Spending uses the same ledger and validation, filters by exact trip ID, retains original currency and dates and never changes another trip. Keep manual entry available. Forecast cost and actual payment are distinct. Link an expense to the recommended trip only on explicit user choice, and allow Everyday Spending.
- Firebase tests use demo data, locally restricted emulators and unchanged Firestore rules. The hosted preview may show clearly that cloud/routing dependencies are unavailable; it must never inherit production data access for testing.

## Stable main components and acceptance

| Current owner | Target and unchanged behavior | Required acceptance |
| --- | --- | --- |
| `TripPlanner` | My Journeys hub (manual/Pip, drafts, archive) and independent Favorites, Daily Spending and account entry. | Create manual/Pip trips, pause/review drafts, restore saved views, keep unlinked daily expenses accessible with no trip, no implicit writes. |
| `TripFavorites` | My Favorites: global saved attractions, food and events, country grouping, qualified city/type filters, create or add to a trip. | Browse and delete with no trip, distinguish same place name across countries; reject wrong destination or event date; cancel writes nothing; actual scoped Pip input. |
| `SpendingCalendar` | Daily Spending: date navigation and selected day's ledger edit/delete, notes, and trip’s day link. | Day/month totals match records; refund/edit/removal behavior stays unchanged, a date without trips can still accept a payment. |
| `SpendingReports` | Daily Spending: historical accounting views and saved transaction categories. | Preserve selectable periods. Planned amounts never appear as paid; unlike currencies are not summed. |
| `TripBudget` | Existing Daily Spending entry plus My Spending's current trip budget and stop estimates. | Saved currency, valid zero limits, locked archive policy, difference between actual, estimated, missing and free. |
| `TripInsights` | Daily Spending trends and historical My Journeys. | Report real entries by currency and scope; preserve archive IDs, existing history and classification. |
| `TripSync` | My Account / Sync: verified email sign-in, explicit device snapshot, individual cloud copies, review and conflict protection. | Clean and stale same-ID restores, cancel, unauthenticated/unverified denial, distinct accounts, separate browser stores and no unintended overwrite. |
| `TravelWorkspacePanel` | My Account / Sync: optional structured trips, visits/progress, favorites, expense and budget sync, account tools. | Newly verified isolated workspace, separate from legacy trip backup. Preserve permissions, account actions and local records after signing out. |
| `PipItinerary` | Shared identity/date/stage context for Overview; My Plan day editor, calendar, map, accommodation and transport, manual and Pip flows. | Two trips, date switches, keyboard/browser Back, old links, literal map and no-coordinate disclosures, retained unsaved edits and no spontaneous save. |
| `TripLifecycle` | Overview shows real stage; My Memories shows actual confirmed visits and existing report; TripDayReview remains near active planning. | Only explicit confirmation records a visit. Planned, visited and never confirmed remain distinct; canceled only if persisted. Start/finish/reopen affect the same trip only. |
| `TripDecisionReview` | Existing My Plan time/weather/overlap/budget review; verified inputs can later support What If. | Keep explicable local findings, forecast date and freshness, no automatic change. |
| `TripAdjustment` | Existing travel-stage My Plan modifications; What If may reuse safe validators. | Preview, stale/lock check, explicit apply for the selected trip/day only, decline leaves original unchanged. |
| `TripRouteCheck` | My Plan calendar/map route tool (walking, driving, transit). | Actual street network and signed timetable where sourced, real durations; no fictional route, clear dated gaps and official fallback. |
| `PipDayReplan` | Existing scoped My Plan day replan, with review and confirmation. | Existing fixed/visited stops, remote and other-trip records untouched; explicitly selected eligible Favorites and no private ledger/notes in model calls. |
| `PipFillTrip` | Existing My Plan and starter or guided draft fill. | Blank/partial/no response, free-provider fallback, arrival-day constraints, dated events, stale reviews and saved-trip isolation. |
| `TripReportVisuals` | My Memories confirmed-visit schematic and per-currency totals, existing report downloads. | Compare confirmed actuals with preserved plan, never present schematic as road route, maintain local/private export. No photo infrastructure in this phase. |

## What If is a new, separate engine, not a relocation of established tools

The stable product has weather/time/budget checks and review/apply flows, not a scenario engine or a historical unified FX service. Evaluate Sleep More and Slow Down without invented travel/availability inputs; gate Rainy Day on valid dated weather or explicit hypothetical rain, Save Money on disclosed reliable estimates and a shared FX snapshot, Walk Less on actual network mode/durations, and Surprise Me on explicit source-backed eligible choices. Where a fact is missing, show why no verified proposal could be generated. Distinguish projections and facts in the comparison. Keep simulation in-memory until explicit confirmation, check revision and locked/visited items before apply, and don't overwrite a more recent edit during undo. Never alter actual payments, confirmed visits, bookings or other trips.

## Baseline gate

Run stable main’s browser tests and map each improved route against these behaviors before selectively reusing code from drafts. Include unlinked manual and trip-scoped payments, payment edit with tab changes and multiple currencies, favorites with no trip, locally isolated sync, no venue/no route/partial, Pay/Visit as explicit events, pin coordinates, navigation and UX at phone/tablet/desktop. Record exact head, environment, data sources and evidence. Keep public stable until explicit approval.
