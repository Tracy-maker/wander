# WanderWhiz: from saved place to completed trip

**Core job:** Turn the places you want to visit into a trip you can actually follow.

1. **Explore.** Pick a city, browse sourced places or events, then save a place or explicitly assign it to a matching itinerary day. Browsing a different city does not change a saved trip.
2. **Plan.** Start with blank days or review a Pip draft. Confirm before saving; address resolution is optional, and a missing location never prevents an activity being saved.
3. **Travel.** Open a selected day, use confirmed map points, adjust the order, see that day’s weather or events for its destination, record actual visits and optionally link real payments to the trip.
4. **Look back.** Finish and archive deliberately. Read or download the recap and open its linked spending record. Unchecked visits aren’t counted as completed. A spending CSV is exported from the browser; it is not shared automatically.

## Boundaries

| Context | Source of truth | Does not change |
|---|---|---|
| Current location | Explicit browser permission and location lookup | Saved destination, past expenses |
| Explore or trip-day weather/events | User-selected city or a trip-day link | Existing itinerary unless the user explicitly adds a stop |
| Planned budget | The itinerary's saved currency and known estimates | Actual spending records |
| Actual spending | Currency recorded on each receipt; itinerary link only by choice | Other currencies, the itinerary's budget |
| Trips and visit records | Local browser data | No implicit GPS, automatic completion, or account requirement |
| Optional cross-device sync | Legacy explicit trip copy; reviewed device backup; separately opted-in private account workspace (where enabled) | No automatic upload at sign-in, no chat transcripts, no silent conflict winner, no automatic deletion. Record coverage differs between these modes; see the [data privacy guide](DATA_PRIVACY.md). |

Routes such as `/api/discover`, `/api/city-guide` and `/api/events` read bounded public travel data; `/api/trip-location` provides location metadata, not trip identity. `/api/travel-agent` is a bounded, read-only planning and information service; the browser only changes itinerary data after an explicit user action. See [data privacy](DATA_PRIVACY.md) and [design and user validation](design-and-user-validation.md).

## Release limits

- Presence in a provider response does not guarantee opening hours, price, organizer inventory, or worldwide coverage. Straight-line location context is not travel time. Routes uses verified Walk/Drive street-network results; if a path or time is missing, it remains unknown. Public Transit routing is retired.
- Weather forecasts are date-range limited; reference exchange rates are not settlement quotes, and different currencies are never summed without conversion.
- Free-model availability and response time depend on the upstream service. Local fixture tests verify fallback behavior, not global coverage.
- Owner isolation can be tested in a synthetic emulator. Account-level production checks, optional wider sync, and external feedback need specific authorization and verification.
- Product metrics and first-time-user observations must be collected from actual, consenting use. Browser regressions are not research participants.
