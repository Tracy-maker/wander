# Events gateway

There is one public read-only entry point, `GET /api/events`. The existing site sends a validated city, ISO country, coordinates, IANA time zone and local date range. There are no provider URLs, keys or country-specific routes for users to choose.

- `index.mts` validates the request, runs the matched providers in parallel, combines and deduplicates their results, keeps a short cache, and reports failed sources or capped results. An empty feed means no listings from the checked sources, not that a city has no events.
- `regions.mts` maps countries to five server-side catalogues; unlisted places retain the default source.
- `providers.mts` contains the adapter registration table and existing adapters. A source can serve multiple regions. Add a provider once, explicitly define its geographic scope and allowed URL, validate and normalize its results, and provide tests for the venue's local dates, source attribution, partial failure and zero listings. Do not scrape closed sources or expand a licence beyond its documented use.
- The public directory in `src/utils/regionalEventCalendars.ts` is a separate list of click-through calendars. A link is not an ingested feed.

The fixed public catalogue is not a password store: there are no credentials in these files, and no new authentication wall for travelers. Optional credentials (currently `TICKETMASTER_API_KEY`) belong only in server runtime environment variables. For hosting, use Vercel sensitive server settings scoped to the correct environment. On a developer machine use the ignored `.env.server`; the versioned `.env.server.example` contains blank placeholders only. Never put real keys in Git, browser variables, URLs returned to the client, log output, or a text file "protected" with a shared password. Without a configured key, the optional adapter does not run. This migration does not provision, move or rotate credentials.

## Jakarta curated pilot

The Jakarta adapter is deliberately a small, manually checked snapshot of event facts, verified 14 December 2026. It is not an import of Enjoy Jakarta pages or a scheduled feed. The Ancol market and Melawai dates are sourced from the [Jakarta government's Christmas programme](https://www.jakarta.go.id/natal/kegiatan/); the race is listed in the [official 5 Centuries event portal](https://5centuries.jakarta.go.id/events/isekai-run-vol4). No images, organiser descriptions, hours or price assumptions are used. The citywide Festive Wonders campaign is not a scheduled venue session and does not mark every day. The gateway identifies the snapshot and partial local scope; London, Bali and other destinations retain their existing behaviour. Outside the recorded date intervals no snapshot provider runs. A durable calendar should add documented, reusable official sources to the same registry rather than clipping data from page markup.

### Temporary provider outages

The shared Agenda service keeps the last complete, nonempty batch per provider
and exact calendar search (city, country, timezone, area and date range). If
one upstream fails, the service can keep only that provider's previously checked
listings with current results from healthy providers; current duplicates win.
The response marks coverage incomplete, lists cached providers separately, and
retains the oldest contributing check time. A complete empty result clears that
provider's older listings. Partial or capped responses cannot reset snapshot
freshness; snapshots are process-local, bounded and valid for at most ten minutes.
Missing provider evidence is not proof that the city has no events.
