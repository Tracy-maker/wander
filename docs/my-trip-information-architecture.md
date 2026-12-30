# My Trip — distinct itinerary and route workspaces
Baseline: stable Main ec374514360644a800ac3f6e2c1b6411c46336ca.

- Five peer modules: My Itinerary (view=plan, legacy compatible), My Routes (view=routes), What If, My Spending, My Memories. Overview remains a utility, with trip settings, exports and deletion.
- Itinerary is a compact schedule. Dates, inline calendar, weather, date management, add-stop choices, review/replan, and existing stop commands remain here. Add stop links to existing manual, Explore, saved places/Pip and accommodation flows. Removing a date, even if empty, requires confirmation.
- My Routes uses the same active day and itinerary items, no second storage model. Route list supports marker selection, hiding and mobile bottom tray, existing Walk/Drive verified route planner, existing map full screen, all-stop fit. Result details collapse independently and remain truthful on route failure. Existing provider, quota, authentication and data logic unchanged.
- Legacy view=plan&page=map and view=plan&page=settings remain valid; existing date and favorite handoffs remain supported. Existing Agenda remains external to My Trip; adding events from Agenda still works. No new transit, route API, cost, schema or Firebase rule.
- Preview must validate date persistence, edit/save/reload, map/list selection and marker fit at phone/tablet/desktop, routes/partial failures without fabricating data, existing What If/spending/memories and user data isolation. Do not promote this branch to production without explicit approval.
