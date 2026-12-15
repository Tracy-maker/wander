# Agenda coverage review — 15 December 2026

Investigation, not a global coverage percentage. The eight independently chosen
cities below were outside the reported Jakarta, Thimphu and Timor cases.
The production `/api/events` response was queried with the city's country code,
coordinates, IANA zone and the complete December 2026 calendar range.

| City | Holiday records | Event records | Connected event sources returned |
| --- | ---: | ---: | --- |
| Tallinn, Estonia | 0 | 0 | Ticket Fairy |
| Valencia, Spain | 0 | 0 | Ticket Fairy |
| Oaxaca, Mexico | 0 | 0 | Ticket Fairy |
| Accra, Ghana | 0 | 0 | Ticket Fairy |
| Tunis, Tunisia | 0 | 0 | Ticket Fairy |
| Fukuoka, Japan | 0 | 30 | Ticket Fairy, joino |
| Hobart, Australia | 2 | 0 | Ticket Fairy |
| Dunedin, New Zealand | 3 | 0 | Ticket Fairy |

These are point-in-time response counts, not a census or an assertion that
any of these cities have no events. A provider's returned count is not
an independent validation of relevance or completeness. A holiday count
of zero for a single month is not on its own evidence of a missing holiday.

Confirmed misses:
- Tallinn's [official public holiday table](https://www.eesti.ee/en/artikkel/republic-of-estonia/republic-of-estonia/national-public-and-school-holidays) includes 24–26 December. Its [official destination guide](https://web.visittallinn.ee/eng/visitor/christmas) documents a Christmas Market continuing through 6 January.
- Ghana's [Ministry of the Interior](https://www.mint.gov.gh/public/media/press-releases/declaration-of-friday-4th-december-2026-as-a-statutory-public-holiday) nationwide Farmers' Day applies to Accra and all other Ghanaian locations.
- The [City of Hobart event calendar](https://www.hobartcity.com.au/Things-To-Do/Upcoming-events) supplies dated local listings absent from the connected feed. The public link is not evidence of redistribution permission.

## Failure modes

- National coverage depends on the countries and years in the checked-in
  verified tables, not the continent or programming language. Beyond those
  tables, a city lookup can succeed while the holiday calendar is unverified.
- Event routing by continent does not provide a matching feed on its own.
  On the 122-city offline routing inventory, 102 planned only Ticket Fairy
  and 52 of those had a link-only local directory. The routing inventory is
  not a live success measurement.
- National holidays and local listings have different geographic rules; a
  holiday must not imply an associated event, and an event must not be
  silently copied across neighboring jurisdictions.
- Proof of source compatibility is not proof of coverage. Audit against
  known, dated official examples, including cross-month events and places
  that share a zone but not a jurisdiction.

## Data model and operations

1. Compile reviewed national holiday evidence into a country/year index shared
   by the client and API. States and municipal overrides still require their
   own explicit scopes. The Python date library remains a gap detector and
   cannot promote any ordinary candidate. Estonia and Ghana use the same
   generator; no per-city service or runtime API calls are added.
2. For events, prefer one reusable parser per open feed format, not one
   client per city. Discover candidate sources through curated national and
   regional catalogues. Ingest documented reusable feeds in a bounded
   background job; normalize source, geography, dates and status; deduplicate
   and review incomplete or changed entries. Keep pending/not covered, genuine
   empty results and fetch failure separate. Load last-good validated data
   from the API; do not crawl arbitrary sites during a visitor's request.
3. Keep city-level confirmed positives and cross-border negatives as
   regression checks, and sample new countries and non-capital cities at
   regular intervals. Release is not measured by a growing source count.
