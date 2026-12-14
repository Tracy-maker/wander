# Events: five regional catalogues, one gateway

`Events page → /api/events → regional provider selection → one calendar response`

1. The browser supplies a city, country, local time zone and date range. The application does not guess an unrelated city when a country's popular-city list has one option. Named city search stays available.
2. The server matches one of five travel catalogues (Asia, Europe, Africa, Americas, Oceania). The catalogues are modules/policies, not five public URLs or mandatory vendors. A provider can serve multiple catalogues. See [the gateway README](../server/events/README.md).
3. The gateway tries the registered geographic sources, combines compatible listings, filters inconsistent dates/locations, deduplicates matching titles/venues/dates, and labels missing or capped results. It uses a time-limited last good snapshot for an eligible outage, distinguishes an empty day from a failed lookup, and offers a bounded retry. Official local calendars are click-through alternatives, never counted as ingested data. Real key values stay in the server runtime only.

## Baseline evidence from five independent audits

Queries covered December 2026 and represent audited cities, not an entire continent. Counts are returned listings after applicable filters; they change as data sources change.

| Region | What the checks found | Improvement / limitation |
|---|---|---|
| Asia | Singapore 9; Kuala Lumpur 0 in December (2 in February); Delhi and Bengaluru 1 each on December 25; 19 city samples overall. Existing Joino Japan queries sometimes hit their 30-row cap. Dubai Ticket Fairy results included long, open-date tourism packages, not dozens of timed activities. | Seoul's keyless existing regional feed and more official city links; prevent abnormally long Ticket Fairy ranges from painting every day. |
| Europe | Ticket Fairy returned HTTP 200 with 0 December rows for Moscow, Saint Petersburg, Paris, Rome, London and Berlin. [Visit Petersburg](https://visit-petersburg.ru/en/event/) nevertheless had dated events. | Moscow and Saint Petersburg searchable by common names and scripts; Russian and additional city directories. Paris ODbL and Berlin open-data APIs are future candidates, not enabled here. |
| Africa | Cape Town, Johannesburg, Nairobi, Cairo, Marrakech and Lagos each returned 200 with no Ticket Fairy rows. [Cairo Opera House](https://www.cairoopera.org/en/calendar) independently lists real events. | Six city/venue calendars added as links. No licensed keyless ingest was established for these audited cities. |
| Americas | Mexico City yielded five plausible December records after excluding wrong-place/other-month data and an erroneous almost year-long October show. Nine other sampled cities returned no valid December Ticket Fairy rows. | Prevent the bad interval from painting the calendar; official links include [Mexico City](https://www.data.cultura.cdmx.gob.mx/), [Bogotá](https://bogota.gov.co/que-hacer/agenda-cultural), and [Buenos Aires](https://turismo.buenosaires.gob.ar/es/eventos). |
| Oceania | Ticket Fairy by itself returned no valid December rows in Brisbane or Sydney; NZ 22 tested locations yielded 3, and 10 representative Pacific destinations returned none. Melbourne had substantially more through additional providers, with snapshots varying under outages. | [Brisbane City Council open data](https://data.brisbane.qld.gov.au/explore/dataset/brisbane-city-council-events/) is a keyless local source, bounded by date and result caps; linked public calendars remain for the other places. |

The app credits the [Brisbane CC BY 4.0 dataset](https://www.data.qld.gov.au/dataset/brisbane-city-council-events) and [Come Alone / Meet & Mint](https://comealone.app/developers/) where used. The latter is enabled under its documented non-commercial tier for this portfolio. Neither implies that every event in the region is known.
