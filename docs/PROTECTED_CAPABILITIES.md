# Protected capabilities

Baseline: current stable production at `https://wander-liard.vercel.app` and the exact stable main SHA noted in each release dossier. Code presence is not acceptance. Record discoverability, completion, failure states and actual result in both environments. A verified baseline limitation is not license to shrink the capability.

| Capability | Minimum preserved verification |
|---|---|
| Global identity and location | Correct city/country/region, uncertain/duplicate names, locale/zone, search suggestions, explicit location consent and cross-feature destination continuity. |
| Discovery and stays | Existing categories and maps, authentic links and sources, filters, favorites, joining a trip, unconfirmed website and missing evidence handling. |
| Events, holidays and coverage engineering | Live/curated source provenance, distinct activities/holidays/sights, dedup, ISO country/subdivision overlays, Python audits and test/history/metrics, cached graceful failures, dashboard. |
| Real route stack | Existing OSM graph and shared road service gateway remain; walk and drive with source/coverage/time, data gaps, all-day edit recompute and no synthetic travel totals. Public transport routing was explicitly retired by the owner on 30 Dec 2026; retain historical travel/expense entries but never query or advertise transit providers. |
| Planning and Pip | Manual plan and draft → explicitly save Pip plan, verified free fallback and failure, complete calendars/maps/editing, history/archive/export and cross-trip isolation. |
| Independent favorites and spending | Test with no trip, cross-city favorites, everyday and trip expenses, in-trip entry/edit/delete, reports/limits, actual vs estimate, currencies and historic snapshot. |
| Firebase | Visible email login/verification, authorized safe separate configuration, two-profile sync and recovery, permissions and conflicts; show local/cloud/failure state; existing data never accidentally overwritten. |
| Design, resilience and security | Keyboard/touch, reflow and responsive operation; local partial failures do not disable working functions; existing tests, access boundaries and logging safety do not degrade. |
| Operational boundaries | Stable domain and rollback reference, no payment or new paid dependency, no production access in preview tests. |

Exceptions need explicit product approval plus an impact/migration plan. Removing a duplicate shortcut is permitted only after verifying users can still complete the original task on the relevant device. See [Main component crosswalk](MY_TRIP_MAIN_CROSSWALK.md) and [acceptance](ACCEPTANCE_CHECKLIST.md).

**Mandatory release evidence:** The [production release gate](RELEASE-GOVERNANCE.md) governs every modification, merge, deployment and rollback. Infrastructure and provider authorization are protected capabilities, even when the change only touches UI. Build/CI success alone is not acceptance; do not promote until the exact staged production target passes configuration and real end-user business checks.
