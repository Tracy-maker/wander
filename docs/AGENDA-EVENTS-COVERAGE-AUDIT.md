# Audit the Agenda events source inventory

This command reports configured source coverage without opening each city or contacting providers. Run with Node.js 22.18+ after installing repository dependencies.

~~~sh
node scripts/audit-event-source-coverage.mts --format markdown
node scripts/audit-event-source-coverage.mts --format json > agenda-event-sources.json
node scripts/audit-event-source-coverage.mts --start 2026-12-14 --format markdown
~~~

The default is JSON and today's UTC date. Markdown is suitable for the existing scheduled CI job summary; JSON includes all city rows for tracking. The same city catalogue, regional routing, provider planner, and directory registry supply the audit. Explicit geographically scoped sample cities supplement the built-in catalogue where public geocoding normally supplies the city. An unidentified country does not count toward the identified country total.

Use **candidate source gaps** as a review queue: an official or local directory is already linked, but no additional adapter was planned for that sampled city/date window. This can prioritize adding an authorized feed, not long-term coverage guarantees. A provider marked planned might be a curated snapshot; its name preserves that distinction. Optional keyed providers are disabled regardless of local environment settings. Date windows are passed through the real planner so an expired curated source is not counted as active.

The audit never requests event counts, checks source URLs, downloads venue photos, starts provider work, or claims that a city lacks events. A directory is not a feed. Add new feeds only where reuse is authorized; the reports do not establish provider health, city completeness, or safe removal of other links. Use the existing weekly Agenda job rather than adding another scheduler.
