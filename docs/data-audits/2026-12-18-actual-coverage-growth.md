# Actual coverage expansion: 18 December 2026

## Fixed before/after panel
The original fixed Preview on **d46c986** returned **HTTP 200 with zero Events** in all five location/date cases. Those empty bodies were retained; newer results must be compared using the same city, coordinates and dates. The historical 20-city aggregate and this round's new six-continent seeded rotation are different panels.

| Existing workflow | Fixed witness | Prior live result | Candidate's verified data |
| --- | --- | --- | --- |
| Events | Bolzano, 31 Dec | 0 | BOclassic Südtirol; Piazza Walther |
| Events | Merano, 19 Dec | 0 | Ina Pross Band; Piazza Terme |
| Events | Bressanone, 19–20 Dec | 0 | Silent Disco at the city library, charity market waffles at Piazza Duomo |
| Events | Montréal, 1 Jan | 0 | Hommage à Vienne at Place des Arts |
| Events | Sutton, 13 Feb | 0 | Fundraiser at Mont Sutton |
| Attractions | Rurrenabaque, within 10 km | HTTP 503 | Regional destination guide and independent OSM node agree on Mirador de la Cruz; not a price, opening hours or route claim. |
| Holiday | Vanuatu 2027 (national) | 1 official date | 14 signed official dates, 13 added; no change in country denominator. Coverage across 10 months with a holiday rather than 1. No derived substitute dates. |

The Québec snapshot has a second Montréal date (14 Feb) outside the fixed before/after case. The two existing-adapter sources therefore contribute **7 listed records across 5 municipalities** in the candidate, **6 within the fixed five date windows**. No extrapolation to countrywide coverage. The independent frozen rotation is saved separately and retains all empty/error rows.

### Source and maintenance
- [South Tyrol Open Data Hub API](https://docs.opendatahub.com/use-data/content-api/reference/) uses first-party published data. A single licence-checked CC0 format covers multiple cities without per-city parser logic. Three bounded geographical API requests returned 10 candidate records each, out of advertised counts 288, 217 and 143; of the 30 inspected, only four exact local sessions were staged after an independent venue/date check. Regional breadth is not an estimate based on published search totals. The bounded compiler strips descriptions/images/contact fields, rejects cancelled or out-of-window days, and stores source revision dates plus organiser URLs. Independent proof links are in the review profile and attached to each record. Runtime serves the checked-in snapshot; no South Tyrol call from a visitor session.
- Québec uses one provincial CC BY 4.0 Tourism Events feed. One pinned export (dated 13 Dec) had 1,824 rows, 41 eligible candidates, and 3 corroborated events published in this candidate. Do not count 38 candidates or Québec City. The provider rechecks country, timezone, venue distance and local date. These two event snapshots expire 27 December in each venue's local time rather than silently shipping old entries.
- Vanuatu: [2027 signed PMO calendar](https://pmo.gov.vu/images/Public_Holidays/2027%20Public%20Holidays.pdf); government dates remain distinct from rule estimates. Port Vila can consume the national table through the old Agenda pipeline.
- Rurrenabaque: [regional destination guide](https://rurrenabaquemadidipampas.com.bo/atraccion/urbano-rurrenabaque) and [OpenStreetMap](https://www.openstreetmap.org/node/4281152328). Reuses the existing coordinate-and-radius fallback, never gates on a city label, and skips Wikipedia lookup where there is no reviewed article. OSM attribution remains.
- Transport: no new geographic production or Preview coverage claimed here. The owned Preview worker images already serve the 12 shared footprints; the only ready old Melbourne worker is production-scoped and cannot be used for Preview. A separately packed Melbourne graph passed eight local real road legs, but an immutable Preview worker must prove no additional cost, isolated authorization and full-day parity before activation. It cannot be tacked onto Tokyo: 178,362,249 bytes combined vs 167,772,160-byte raw source cap.
