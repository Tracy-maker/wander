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

## Reviewed local Agenda feeds

WW-052 adds one data-driven offline adapter for local organisers, initially
[Rennes](https://openagenda.com/fr/cet-hiver-a-rennes/events/14941169_foire-dhiver-fete-foraine),
[Pacé](https://openagenda.com/fr/villedepace/events/34348090_un-hiver-a-pace-2026)
[Lanester](https://openagenda.com/fr/rennesuniv/events/47928631_salon-infosup-lanester) and
[Geneva](https://openagenda.com/fr/ville-de-geneve/events/24467932_le-verre-au-dela-de-la-matiere-les-collections-du-cirva-6723119)
(January 3 visit also listed in the [municipal Agenda](https://www.geneve-communes.ch/agenda?page=10)).
The organisers publish these records on OpenAgenda under
[Licence Ouverte 2.0](https://www.data.gouv.fr/pages/legal/licences/etalab-2.0/).
Only the titles, venues, dates, verified admission type, source update date,
and source links are retained. This is not a copy of descriptions or images.
The selected rows were checked against the first-party event pages on
2026-12-16. The cross-agenda mirror was not used: two sampled IDs were absent
there, and the remaining mirror row had a different update date.

To extend or renew, check the originating agenda, venue, local dates, status
and rights for each row; include explicit `listedDates` when there are gaps.
Update `data/reviewed-local-agendas.json` and its review/expiry dates, then run
the test. There are no runtime provider requests, keys, or paid dependencies
for this adapter. Country, time zone, town name, proximity and dates must
match, and the snapshot expires rather than purporting to be a continuous
feed. Other providers are unchanged.

Evidence categories: four additional configured towns for matching dates;
four nonempty gateway results from the dated snapshot; four first-party
records reviewed, not an estimate of global accuracy. Runtime upstream
request success is not applicable (offline); a staged snapshot is not a live
connector or evidence of complete local coverage.
