# Trip workspace — interface contract

The five trip tools are views of the same saved itinerary, not five data stores. The shell (`TripWorkspaceFrame`) owns the trip title, overview/back actions, Pip access and primary navigation. The URL retains its existing `view`, `page` and `date` semantics. No user-data schema, route-provider policy, quota, auth or sync changes are required.

| View | Primary task | Information hierarchy |
| --- | --- | --- |
| My Itinerary | Arrange a day's stops | Date rail/calendar, direct Add stop, compact chronological stops, with manual Set times and reviewable Pip time suggestions when appropriate. Budget belongs in Spending, not a separate itinerary summary. Reorder controls appear only in deliberate reorder mode. |
| My Routes | Inspect or check the day's route | One shared date/transport toolbar, map with a collapsible desktop stop list, verified summary, then the expandable detailed result. On touch layouts the stop list is collapsible below the map; details expand only on request. |
| What If | Compare a proposed change | Scenario, goal, original/suggested metrics, retained/changed visits and uncertainty, then explicit apply/keep/settings/undo. |
| My Spending | Understand and record actual spending | Budget/actual/remaining first, recorded ledger with add expense, separate planning estimates and lower-frequency budget guidance. |
| My Memories | Review actual recorded travel | Visited places, day notes and report; compact empty state rather than a generic large photo. |

## Presentation constraints

- Use existing shared type, colors, control variants and focus indicators; preserve readable 44 px actions and normal text scaling. Five full names remain accessible; compact labels in narrow navigation are scrollable within the tab bar, not the page.
- Use the shared shell width and aligned header for every view. Wide itinerary uses a compact centered reading area without a separate Day at a glance or budget sidebar. Routes uses its map-first working area; the stops list can release its entire column. Pip stays accessible in the Routes header instead of floating over map controls or attribution; the existing draggable companion remains available on other views without changing its saved position.
- Route checks keep their previous provider and cache rules. No speculative line, distance, duration or price is drawn when not verified. An immediate result summary does not replace detailed evidence. A partial failure keeps verified legs, identifies missing connections and exposes the existing recovery actions.
- The public sample is isolated. The first day has nine activities; locations are labeled pins and the sample does not query a live route provider. Its invented example expenses and journal entries are clearly labeled and never saved to an account. Sample planning uses the existing pure comparison rules where inputs suffice; Walk Less requiring verified paths is honestly unavailable in the offline sample.

## Acceptance

Run existing unit/security/type/build-size and browser gates without changing thresholds. The `my-plan-studio` browser fixture contains nine structured stops, verifies five-view shell geometry, date/add/edit/map linkage, and expanded/collapsed map width at 320/390/768/1280/1440. Route tests explicitly reveal detail panels to inspect original evidence; the mobile summary-before-details and non-overlap assertions remain essential. Actual browser fixtures demonstrate interface and business behavior, not live service data or physical-device/Firebase validation. Review the isolated preview before changing Main or production.
