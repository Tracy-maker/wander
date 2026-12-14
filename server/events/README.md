# Events gateway

There is one public read-only entry point, `GET /api/events`. The existing site sends a validated city, ISO country, coordinates, IANA time zone and local date range. There are no provider URLs, keys or country-specific routes for users to choose.

- `index.mts` validates the request, runs the matched providers in parallel, combines and deduplicates their results, keeps a short cache, and reports failed sources or capped results. An empty feed means no listings from the checked sources, not that a city has no events.
- `regions.mts` maps countries to five server-side catalogues; unlisted places retain the default source.
- `providers.mts` contains the adapter registration table and existing adapters. A source can serve multiple regions. Add a provider once, explicitly define its geographic scope and allowed URL, validate and normalize its results, and provide tests for the venue's local dates, source attribution, partial failure and zero listings. Do not scrape closed sources or expand a licence beyond its documented use.
- The public directory in `src/utils/regionalEventCalendars.ts` is a separate list of click-through calendars. A link is not an ingested feed.

The fixed public catalogue is not a password store: there are no credentials in these files, and no new authentication wall for travelers. Optional credentials (currently `TICKETMASTER_API_KEY`) belong only in server runtime environment variables. For hosting, use Vercel sensitive server settings scoped to the correct environment. On a developer machine use the ignored `.env.server`; the versioned `.env.server.example` contains blank placeholders only. Never put real keys in Git, browser variables, URLs returned to the client, log output, or a text file "protected" with a shared password. Without a configured key, the optional adapter does not run. This migration does not provision, move or rotate credentials.
