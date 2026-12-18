# Reviewed exhibition and market hours: 18 Dec 2026
The accepted historical Events audit (9/61) and stricter fixed-cohort rerun (8/61) are not overwritten. The cases below separately measure verified visit hours and exclusions; three reviewed listings must not be reported as a global coverage increase. These are bounded, manually reviewed publisher facts, not a feed, ongoing guarantees, or a copy of editorial text, images or prices. The snapshot expires after 1 January 2027 local time; revalidate dates, hours and published exceptions before refreshing it.

| City / case | First-party schedule evidence | Positive and negative checks |
| --- | --- | --- |
| Melbourne, NGV Triennial 2026 | [NGV exhibition guide](https://www.ngv.vic.gov.au/ngv-triennial-2026-exhibition-access-guide/), 13 Dec to 11 Apr, daily 10:00–17:00 | 24 and 26 December open; 25 December explicitly closed. Distinct from bookable tours and opening day program. |
| Melbourne, Summer Night Market | [Queen Victoria Market organiser](https://qvm.com.au/whats-on/the-summer-night-market/), Wednesdays between 6 Jan and 24 Feb, 17:00–22:00 | 6 Jan open; 7 Jan not part of the market. No exception published at review. Venue only geocoded from [City of Melbourne open data](https://data.melbourne.vic.gov.au/explore/dataset/live-music-venues/). |
| Wellington, Game Worlds: Whakaaturanga Pureiapo | [Exhibition-specific Te Papa press release](https://www.tepapa.govt.nz/about/press-and-media/press-releases/2026-media-releases/level-up-playable-exhibition-brings-iconic-videogames-to-te-papa), 12 Dec to 26 Apr, 10:00–18:00 daily | 24 and 26 Dec open; 25 Dec explicitly closed. Exhibition hours are used, not unrelated alternate hours in site footers. A date is not a claim of ticket availability. |

The [Brussels Winter holidays listing](https://www.visit.brussels/en/visitors/agenda/event-detail.Winter-holidays-at-the-BELvue.5700029411) was not admitted: the organiser's [event header](https://www.belvue.be/en/activities/winter-break) shows a different year to the destination listing, despite matching weekdays in the body. Do not silently reconcile conflicting years. Date-only published leads without explicit venue/days/schedule are not itinerary choices. Preserve underlying sources and validate scope before counting.

## Exact initial Preview baseline (2366b2d)
Requests for Melbourne and Wellington on 24–26 Dec at the same centre locations both returned HTTP 200. Neither organiser-reviewed exhibition returned (0/2 listings and 0/4 verified positive date slots). The Christmas closure controls must be interpreted as *after* showing the open neighbour dates; absent data never proves a closed venue. These purpose-built same-window cases sit alongside, not inside, the older 20-city baseline or six-continent rotations.

## Local candidate checks
544 unit cases and the built Chromium Events suite passed. At 390px and 1280px the reviewed Melbourne exhibition displayed its local visiting hours, could be saved, was absent on Christmas Day, and reappeared on Boxing Day. The local browser used the actual reviewed-source adapter, without external requests. Two hours-only controls used first-party facts; approval does not imply future event or ticket availability.

## Hosted same-window results: b2ef0c9 on the original Preview
- Melbourne and Wellington returned HTTP 200, without quota limitation or partial payloads. The two selected exhibitions went from **0/2 to 2/2 returned** and the four predeclared open-date slots went from **0/4 to 4/4 verified**. Neither listing offered December 25, while December 24 and 26 each had verified local hours. Melbourne 10:00–17:00; Wellington 10:00–18:00.
- Separate Melbourne market control: January 6 returned 17:00–22:00; January 7 was not offered. No general event or travel booking was tested.
- Main stayed at `47a441d`. These are targeted two-city API results, not global coverage or release approval.
- Hosted desktop walkthrough at 1363×936 independently selected December 24, 25 and 26 in the actual Melbourne calendar: the NGV card showed 10:00–17:00 on 24 and 26, disappeared on 25, and both public holidays continued to render. Phone-width regression was local, not a hosted device/browser check.
- Two follow-up verification fixes: offline snapshot audit uses the explicit schedule end while independently enforcing the earlier metadata expiry; the GTFS CLI fixture pins its clock only inside the subprocess test, leaving real service-date checks intact.
