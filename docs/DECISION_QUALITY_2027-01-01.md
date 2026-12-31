# Decision quality and consistency (candidate; Feature Freeze)

Base: confirmed 7271673. The five-module workspace, Home story, persisted
trip schema compatibility, Walk/Drive routing, quota protection, Firebase,
payment ledger and lodging architecture are unchanged. No new API or paid
dependency.

## Comparison semantics

All supported scenarios share the read-only decision metrics calculation.
Original schedule values come from saved stops, not provisional inferred
times. Suggested clock values are preview times. Day span is calculated only
from a fully ordered, non-overlapping schedule with explicit time ranges;
scheduled visit durations, meals/rest, transfers and unallocated gaps are
separate. Unallocated time is not asserted to be leisure or rest. The
walking rows are estimates from the existing verified walking-leg service,
not recorded travel time, driving distance or a guarantee of walkability.
Partial legs have no complete total; hotel/remaining-day/meal-detour scope is
explicitly disclosed. Saved same-currency estimates are not actual payments.
Spend Less separately compares checked optional unpaid estimates with their
source and goal percentage; unknown or differently denominated prices are
never zero. Actual spending, fixed bookings and the original plan are not
changed by preview. Apply/Keep/Undo use existing proof and stale-data checks.

| Scenario | Evidence and remaining constraints |
| --- | --- |
| Bad weather | Forecast or labeled simulation; known outdoor flexible stops, existing verified indoor replacement path, route checks and venue source. No invented hours, unsafe-weather clearance or venue. |
| Sleep more | Later-start and original/custom/flexible finish, retained fixed events/meals, checked gaps, start/finish/span comparisons. Missing times remain explicit; review opening hours before apply. |
| Walk less | Existing bounded stop-order comparison and explicit kilometre/minute goal path. Checked walking legs only, not driving savings. The separate goal path can set aside flexible stops, and the existing first-order comparison can preserve all stops; there is no new transport engine. |
| Spend less | Amount, percentage or checked-cost ceiling; optional/unpaid source and amount comparison. Unknown/paid/foreign currency costs excluded; not a full-trip forecast. |
| Less time | Latest finish or available minutes from the next saved start. Protected stops and meals cannot be falsely declared within an earlier deadline; missing final duration is not a verified finish. |
| Skip a stop | Explicit manual removal with retained order/times or existing separate route optimization. No verified travel saving from manual removal. |

The public sample remains clearly fictional/in-memory. It uses the same
comparison metrics but has no live weather, road, price or venue evidence.
No network quota is used by the sample. It is an orientation tool, not proof
of real provider availability.

## Pip and events

Pip uses existing Explore source-backed prominence, explicit first/returning
visit preferences, favorites/interests, locale, budget, lodging anchors and
proximity ranking. Spatial clustering screens coordinates rather than
claiming verified road distances. Source coverage and hours vary; verified
routes are obtained through existing explicit route checks. No city whitelist.
Sourced single-day event local time and timezone are preserved from Agenda
through Favorites and planning. Date/timezone/duplicates and new fixed-event
overlaps are checked atomically; historically saved data are not silently
rewritten. Unknown duration or nearby connection time is not fabricated. For
conflicts, keep bookings and adjust flexible stops before retrying.

## Visual consistency and verification

Explore, Agenda and Travel Essentials use the established control styles,
visual selection and shared notices while retaining their layouts. Decorative
numbering was removed where it had no semantic purpose. Indexed map stops and
calendar dates remain.

Browser evidence uses synthetic trip records, intercepted fixture route
responses and local browser rendering; it demonstrates comparison arithmetic,
state transitions and responsive interactions, not provider coverage, live
prices, actual travel, physical devices or hosted Firebase synchronization.
No change to release gates. Final CI/CodeQL/preview are tied to the exact PR
head; production is separately approved and deployed.
