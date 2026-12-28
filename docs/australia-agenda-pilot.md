# Australian Agenda pilot — 29 December 2026

This change adds selected dated listing facts in six cities, not a live all-city feed.
The records are manually checked against public publisher listings on 29 December
2026 (destination-local day); publisher titles, venues, dates and admission class
only, no copied descriptions, artwork, hidden endpoints or scraped bulk data.
The review expires at the end of 5 January 2027 in each destination's time zone.
Neither the data nor the local expiry is silently extended. The provider is
additive, used alongside existing live sources; a failed provider remains a
partial result. If all sources fail and the reviewed data do not cover the
requested days, the unavailable state and official calendars remain visible.

| Locality | 29 December evidence | Durable, no-key coverage |
|---|---|---|
| Sydney | [Sydney comedy revue](https://whatson.cityofsydney.nsw.gov.au/events/2026-sydney-comedy-revue) | Official public directory remains. No publicly documented free redistribution API was established. |
| Perth | [Riverside Nights Fun Fair, each evening from 26 Dec](https://www.visitperth.com/events/riverside-nights-fun-fair/) | [DataWA catalogue](https://catalogue.data.wa.gov.au/en/dataset/perth-xb-events-in-the-city-app) describes a CC BY public app but explicitly lists no available API. Do not reverse engineer or assume licensed access to its private backing data. |
| Darwin | [Discovery Centre activities](https://discover.darwin.nt.gov.au/events/discovery-centre-drop-activities), [MAGNT scheduled exhibition](https://www.magnt.net.au/2026-telstra-natsiaa-exhibition) | Discover Darwin uses Everi ([provider's network](https://everi.events/page/network)); no free onward distribution entitlement established. Keep official links. Darwin does not stand for the whole NT. |
| Melbourne | [Test Festival](https://whatson.melbourne.vic.gov.au/things-to-do/boxing-day-test-festival), [guided walk](https://whatson.melbourne.vic.gov.au/things-to-do/free-guided-walk) | Existing Headliner and Live Music Locator adapters retained. No new documented free City of Melbourne events feed established; the city's venues-for-event-bookings dataset is not a dated event list. |
| Adelaide | [CURIOSITY, daily museum sessions](https://whatson.samuseum.sa.gov.au/curiosity), [Christmas at the Mortlock](https://www.slsa.sa.gov.au/events/christmas-at-mortlock-0) | Official visitor calendar/link and organiser pages remain; no documented no-cost distributor API established. |
| Brisbane | [Museum of Brisbane, Tape It! artist session](https://www.museumofbrisbane.com.au/whats-on/tape-it/) | [Council API](https://data.brisbane.qld.gov.au/explore/dataset/brisbane-city-council-events/) is CC BY 4.0 and already live. Existing no-key candidate pipeline staged 240 exact-date rows, including 9 on Dec 29, from exactly two authorised public URLs; source updated 29 Dec and backup expires locally 31 Dec. Export SHA256 8c5941d8dfd1dd17c4c57dac9dd0c97658aa542106f8aa263cb2da2168ac697d. |

ATDW distribution is not free: [official distribution packages](https://support.atdw.com.au/en/articles/44018-distribution-plans-packages)
start at AU$165 per month, and [distribution/API documentation](https://support.atdw.com.au/en/articles/43975-how-do-distributors-access-the-content)
requires subscription. Free event submissions are not free API distribution.
The existing Ticketmaster adapter is optional and requires prior exclusive
free quota confirmation plus durable Redis admission. Do not bypass it to
increase coverage. The live Ticket Fairy/other third-party services were not
called during this review to protect existing quotas.

All six official fallback links were separately reachable as public calendars on
29 December (Sydney, Perth, Discover Darwin, Melbourne, Experience Adelaide,
Brisbane's canonical council calendar). These directories are external links
rather than ingested event jobs and continue to work after the reviewed data
expires, independently of any provider quota. The WA portal's [Joondalup
Events](https://catalogue.data.wa.gov.au/dataset/joondalupevents) dataset is
CC BY 4.0, but declares data last updated in 2016 and limited to that
municipality; it is not a verified current Perth CBD feed and was not enabled.
The open-data standard for council event datasets is documented
[here](https://standards.opencouncildata.org/), but a standard is not itself
a current event feed. There is no assumption of continuing manual curation.
