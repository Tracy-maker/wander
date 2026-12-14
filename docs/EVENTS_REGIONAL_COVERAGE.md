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

## Second pass: source coverage, not just city search (14 December 2026)

Five independent reviews checked the same gateway by region. A city passes a coverage check only when at least one listing matches the requested city and local date, with a verifiable organiser or municipal link. A successful empty response, an upstream failure, and a linked official calendar are recorded separately.

| Region | Verified second-pass result |
|---|---|
| Oceania | Perth: two December listings from one connected source and none for 14 December. The Friday listing's broad 18–25 date range no longer marks intervening days as scheduled. The 31 December event continues past midnight. No second Perth feed met the date, licence and source requirements: the open city permit map is not an event calendar, and the checked authorised feeds had no relevant rows. Sydney, Adelaide, Hobart, Canberra, Darwin and sampled Pacific locations remained sparse. Added direct official links for Adelaide, Hobart, Canberra and Darwin; these are not imported listings. Auckland returned one December listing; Wellington and Christchurch were empty on the checked provider. |
| Asia | Singapore: 9 December listings, none on 14 December. Seoul: 21 for the month in one probe. Kuala Lumpur had 0 in December and 2 in February. Japan's provider recovered on retry, with the Tokyo and Osaka samples both hitting the 30-row cap. New Delhi and Bengaluru each had one verified December listing; Bangkok, Jakarta and several other cities remain sparse. A Hong Kong government culture candidate had 97 verified December programmes through a local opt-in gateway, including one on 14 December, but is not enabled pending its data terms. Hong Kong city search has one offline English/Chinese match. |
| Europe | Madrid has a municipal feed candidate with explicit weekly rules and excluded dates, but the exact per-listing organiser links could not be reliably opened in verification, so it is not enabled. Rome, Moscow, Saint Petersburg, Paris and Berlin still depend on sparse or intermittently unavailable connected sources. Direct city or venue calendars remain links, not search results. Moscow's link is specific to public municipal venues, not the whole city. |
| Africa | Four-city trial via Come Alone / Meet & Mint: Cape Town 5, Nairobi 2, Cairo 2, Lagos 2 in the tested December snapshot. Only verified organiser links and start dates are used; no prices, times, media, or availability are inferred. Johannesburg and Marrakech still returned no listings on the connected source. |
| Americas | Mexico City: 5 December records, none on 14 December after retry. NYC Parks' keyless limited two-week snapshot returned 29 listings on 14 December during one unified-gateway run. The parks feed is not the entire city or month. Data passed a local query, but sampled individual links did not open reliably in the test environment and the source intermittently timed out, so it is not enabled. Montréal, Toronto and several South American samples stayed sparse; Bogotá also returned a source error. |

New providers live in the same backend registry and never get their own public route. When a provider is down, other matching sources still run; the response distinguishes available but limited coverage from a temporary failure, and retains an eligible last-good snapshot. No paid provider was added. Counts are dated snapshots, not global coverage claims.

## Agenda browser and live-gateway retest (14 December 2026)

An independent layout reviewer switched Bangkok → Singapore → Bangkok at desktop
and phone widths, including the 850/851px boundary. Singapore sends no Nearby
request and uses the two-column desktop fallback. Bangkok's Nearby panel paginates
two attractions and ignores candidate cities across the national boundary.

Five additional independent reviews used Chromium interactions and separately
sampled real providers. Australia covered all eight state/territory capitals and
Auckland, including date-specific holidays, a real Perth listing and no false
19 December badge. Singapore, Tokyo, Osaka, Seoul and Busan were explicit Asia
cases. Offline city lookup and the official fallback now reach Busan; its
connected event source did not return listings in the sampled window. Japan's
Joino initially failed, then returned capped results on retry. Europe sampled
London, Paris, Berlin, Rome and Russian cities with sparse connected coverage.
Africa reproduced the four-city pilot and the remaining two-city gaps. In the
Americas, Mexico City's 17 and 18 December listings opened from the local browser
and were checked against their listing sources; several other cities remained
single-source and empty. Sampled empty results are not absence of local events.

These checks used a locally run Beta 7 candidate and emulated phone widths, not
the protected Vercel preview or physical phones. No new service was enabled.
