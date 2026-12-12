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
- Each changed feature has a regression test; all unit/server tests, TypeScript, React build, browser artifact check, browser regression and Firebase emulator authorization tests must succeed on the exact release commit.
- Check 320, 390, 768 and 1280 px viewport widths; no horizontal page overflow or inaccessible controls. Check Pip opening and dragging on mobile.
- Exercise actual actions, not just presence of headings; verify city change, image fallback, date filter, category icon, currency math and data persistence.
- Distinguish mocked provider tests from live provider smoke tests. For important destinations verify useful actual results; if public providers fail, show curated verified options where available and explicit limitations elsewhere.
- Verify production target and commit on Vercel, then check runtime errors. No credentials in code and no paid activation.
- Keep pending API work separate until explicitly approved.

### Promotion and credentials

- The GitHub workflow runs these tests; it cannot enforce branch protection or Vercel promotion by itself. Unless required checks and deployment controls have been confirmed in the hosting settings, the release owner must keep the candidate on preview and verify the exact commit and both green verification jobs before a production promotion. A deploy can be live only after the hosting provider confirms the production alias points to it.
- Use fake accounts and fixture data with the Firestore emulator. This checks the rules in the repository; it does not certify which rules are active in the live Firebase project. Do not test with traveller data or change Firebase/Vercel settings as part of an ordinary code verification run.
- The client build check uses synthetic provider credentials and fails if one enters distributed JavaScript or a source map. It does not read real production settings. The Firebase browser configuration is intentionally public and does not replace access rules. Store optional private discovery credentials only in server settings: `MAP_RAPIDAPI_KEY`, `MAP_RAPIDAPI_HOST`, and `TICKETMASTER_API_KEY`. Remove legacy browser-prefixed private variables from deployment settings through the release owner; review and rotate any credential known to have been distributed.
- Browser configuration must also appear on the explicit public allowlist in `scripts/client-scripts.cjs`. The build and dev server load dotenv files, then discard other browser-prefixed variables. Never put a secret in an allowlisted setting or embed it in a public provider URL.

### Older open pull requests reviewed on 12 December 2026

This is a release-scope review, not approval to close or merge older PRs. A matching feature does not prove every old change was carried forward.

| PR | Release decision |
| --- | --- |
| [#114](https://github.com/Tracy-maker/wander/pull/114) | Current planning/spending and cross-border currency baseline. Keep it in the candidate rather than starting over from an older branch. |
| [#86](https://github.com/Tracy-maker/wander/pull/86), [#67](https://github.com/Tracy-maker/wander/pull/67), [#17](https://github.com/Tracy-maker/wander/pull/17) | Later work covers the main daily itinerary map, clock limits and nearby/favorite city attraction journeys. Use current modules and tests; do not reintroduce the old implementations. |
| [#33](https://github.com/Tracy-maker/wander/pull/33), [#35](https://github.com/Tracy-maker/wander/pull/35), [#55](https://github.com/Tracy-maker/wander/pull/55), [#62](https://github.com/Tracy-maker/wander/pull/62), [#63](https://github.com/Tracy-maker/wander/pull/63), [#68](https://github.com/Tracy-maker/wander/pull/68) | Overlap current Pip, city, event or clock code. Review any remaining intentional behavior against the TypeScript versions before porting; do not merge these older variants wholesale. |
| [#16](https://github.com/Tracy-maker/wander/pull/16), [#41](https://github.com/Tracy-maker/wander/pull/41), [#75](https://github.com/Tracy-maker/wander/pull/75) | Provider alternatives and diagnostic branches, not evidence of a production route. Keep separate until provider eligibility and live tests are confirmed. |
| [#13](https://github.com/Tracy-maker/wander/pull/13), [#84](https://github.com/Tracy-maker/wander/pull/84) | The candidate already has an Events page and a Coin Cove guide. Unique event persistence/coverage and alternate artwork have not been proven equivalent; keep out of this release unless explicitly selected and revalidated. |

## Global attraction acceptance (owner clarification)
- Both Nearby City and Favorite City must query arbitrary geocoded cities, not only curated destinations. Target 6–10 distinct locally relevant sights, minimum 5 when verified sources provide them.
- Test live results for randomly chosen non-curated cities across continents, including local-language place names. Count after deduplication and closure filtering; check locality, genuine tourist relevance, and photo identity. Never substitute unrelated cities or invent missing attractions.
- Public source shortages must be visible as partial results, not represented as a successful minimum-coverage test. No new paid service. Travel City remains an events feed.
