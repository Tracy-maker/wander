# WanderWhiz release supervision
Seven public routes, one cross-page assistant. Four work queues plus release supervisor; these are responsibilities, not fictitious autonomous agents.

| Queue | Responsible routes | Acceptance focus |
| --- | --- | --- |
| Discovery | /maps, /attractions, /events | Real records, correct location, city dropdown, six-plus recommendations where verified, no false photos/prices, date controls, favorites |
| Experience | /, /weather, /time | Navigation, real forecast/time, timezone greeting, typography and mobile layout |
| Trip | /trip | Favorites, category icons, date selection, original currencies, budget math, persistence |
| Pip | All routes, assistant panel | Friendly copy, accessible launcher, device-local greetings, free-only AI quota, no paid fallback; live model remains disabled pending credentials and provider verification |
| Supervisor | All routes and shared infrastructure | Independent acceptance, regression tests, release decision, real deployment verification |

## Release gate
- Each changed feature has a regression test; all unit/server tests, React build and browser regression must succeed on the exact PR head before merge.
- Check 320, 390, 768 and 1280 px viewport widths; no horizontal page overflow or inaccessible controls. Check Pip opening and dragging on mobile.
- Exercise actual actions, not just presence of headings; verify city change, image fallback, date filter, category icon, currency math and data persistence.
- Distinguish mocked provider tests from live provider smoke tests. For important destinations verify useful actual results; if public providers fail, show curated verified options where available and explicit limitations elsewhere.
- Verify production target and commit on Vercel, then check runtime errors. No credentials in code and no paid activation.
- Keep pending API work separate until explicitly approved.

## Global attraction acceptance (owner clarification)
- Both Nearby City and Favorite City must query arbitrary geocoded cities, not only curated destinations. Target 6–10 distinct locally relevant sights, minimum 5 when verified sources provide them.
- Test live results for randomly chosen non-curated cities across continents, including local-language place names. Count after deduplication and closure filtering; check locality, genuine tourist relevance, and photo identity. Never substitute unrelated cities or invent missing attractions.
- Public source shortages must be visible as partial results, not represented as a successful minimum-coverage test. No new paid service. Travel City remains an events feed.
