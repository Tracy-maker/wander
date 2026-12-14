# Events holidays: 2026–2027 verification

A gold dot is a holiday or observance, never an event. On the selected date a compact card tells travellers the official name, applicability and source. Holiday markers are announced by screen readers, not communicated by colour alone. A holiday does not claim that a business is closed or a ceremony is listed. The Events API returns `holidays` separately from `events`; the UI uses the same versioned snapshot to remain usable if an event provider is down. No paid or live per-city holiday API is needed at runtime.

## Australian priority

The eight capital cities use 2026 and 2027 jurisdiction calendars, checked against [Fair Work 2026](https://www.fairwork.gov.au/employment-conditions/public-holidays/2026-public-holidays), [Fair Work 2027](https://www.fairwork.gov.au/employment-conditions/public-holidays/2027-public-holidays) and state/territory sources. A shared timezone is not a state identifier. Brisbane's Ekka, Melbourne and Geelong Cup days, Hobart's show and regatta, and Darwin Show Day have explicit locality rules. Perth's King's Birthday is not inferred for regional WA. Queensland's Christmas Eve starts at 18:00, and South Australia's and the NT's part-day holidays start at 19:00. Tasmania's [current legislation](https://www.legislation.tas.gov.au/view/whole/html/inforce/current/act-2000-096) prevails where the national list omits Easter Sunday 2027. The unconfirmed 2027 AFL holiday and bank-only NSW holiday are not marked as public holidays.

- **2026 Anzac Day:** 25 April in all eight capital jurisdictions; 27 April additionally in ACT, NSW and WA only.
- **2027 Anzac Day:** 25 April in Victoria, SA and Tasmania; 25 and 26 April in ACT, NSW, and WA; 26 April as the public holiday in Queensland and the NT, with 25 April labelled a commemoration there.
- Outside reviewed cities the calendar does not guess metro or regional exceptions. The code links to official sources, not to guessed venues or trading hours.

## Five-region independent review

| Region | Examples retained and test boundaries |
| --- | --- |
| Oceania | The AU profiles above; New Zealand's [national and local anniversary days](https://www.govt.nz/browse/work-and-tax/public-holidays-and-work/dates-for-public-holidays-and-anniversary-days/), plus verified examples for Fiji and Vanuatu. NZ conditional observed Mondays are labelled; they do not imply both days off for everyone. |
| Asia | Japan's [cabinet holiday calendar](https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html), Singapore's published government dates, mainland China's annual holiday periods, and selected Hong Kong, Malaysia, Indonesia, South Korea, Thailand, and India entries. The mainland holiday period is not applied to Hong Kong. Separately scoped government-office dates do not imply broad closures. |
| Europe | [GOV.UK](https://www.gov.uk/bank-holidays) bank holidays by division, [France's open data](https://www.data.gouv.fr/datasets/jours-feries-en-france), and selected Rome, Madrid, Berlin, Edinburgh and Russia fixtures. This does not use a global “move everything to Monday” rule. |
| Africa | Verified examples from South Africa, Kenya, Morocco, Egypt and Nigeria. No projected lunar dates or extrapolated national observances across borders. |
| Americas | Federal US dates labelled as federal, municipal and provincial examples for Toronto, Montréal and São Paulo, and selected official dates for Mexico City and Buenos Aires. Staff-only or agency-specific calendars do not imply city-wide closures. |

Outside these scopes and the 2026–27 verified window, no badge is intentional; it is not proof of a normal trading day. Refresh snapshots from the official published dates and re-run tests before adding a date or region. Source URLs, scope and test fixtures are retained next to the facts; there is no runtime scrape, generic provider, key, or new service. The UK snapshot uses the Open Government Licence and the French snapshot uses Etalab Open Licence 2.0. Other compact lists record independently reviewed dates and original descriptions.

## Agenda five-region follow-up (14 December 2026)

A fresh regional pass found gaps even where local holidays already appeared. The
2026–27 snapshots were expanded for Berlin, Italy and South Africa using their
official calendars. Rome's patron day is still local; South Africa's following
Monday is also a public holiday when the fixed date falls on Sunday. Christmas
was added for the reviewed Ontario, Quebec, Brazil and Argentina scopes. Ontario
Boxing Day remains distinct from Toronto municipal offices' 2026 observed date.
Links continue to identify the relevant authority. These changes do not establish
complete holiday coverage for every international city.
