# Integrated preview acceptance checklist

Mark each row with exact branch, commit SHA, build/deployment URL (when suitable), test command/browser/fixture or source, observed output and known limitations. Compare against stable main and the deployed alias; passing a build, a screenshot or the presence of code alone is insufficient.

- [ ] Branch reconciliation: compare main, live deployment, #145–149, #153–158 and other applicable drafts; record copied, superseded and deliberately deferred behaviors. No main merge, production changes or unapproved data migration.
- [ ] Explore and Agenda: global qualified city search, denied location, all categories and scoped filters, viewport vs city, list/map, verified sources, favorites and trip integration, venue/destination lodging link, date restoration, live sparse case and offline fixtures.
- [ ] My Trip: four global and five trip-specific sections; legacy URLs, back/forward, reload, date and drafts; manual and Pip draft-save, fallback failure, two trips; calendar, stay/return, whole-day route rerun after a stop change, source-backed walk/drive/transit, partial failures.
- [ ] Money and memories: no-trip and Everyday, trip in-place add/edit/delete, scoped and multi-currency reports, known and unknown FX, historical rate unchanged, no estimates in actuals, planned vs visited vs canceled, notes and export.
- [ ] What If: no save before confirmation, original and differences visible, protect fixed/visited/locked items and payments, conflicting constraints, stale apply, undo, unknown prices/weather/route, no provider dependency in core local scenario.
- [ ] Sync/security: separate emulator or confirmed safe project only, two isolated browsers, email verification, sandbox sync/restore/conflict/offline tests and rules, hosted read-only integration checks separately; never reuse production permissions for a test.
- [ ] Global data: seeded 30/50/20 runs, true gaps vs outages/limits, city/month coverage and small-town cases; distinguish automated fixtures, true live checks and complete absence of evidence.
- [ ] Visual and access: baseline and candidate screenshot pairs, desktop/tablet/mobile including the six widths in the [design system](DESIGN_SYSTEM.md), keyboard, zoom, assistive technology and failure representations; review journeys in more than one browser where feasible.
- [ ] QA and privacy: static/CI, browser and Firebase rules, clean logs, request/asset budgets and no native data contamination. Identify evidence by exact candidate.
- [ ] Delivery: once complete, one integrated Vercel preview with scoped findings, screenshots and unmet criteria. Do not mark unknown as passed. Record final approval before merging or promotion; preserve the current domain and stable rollback target.
