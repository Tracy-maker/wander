# Agenda: Estonia open-data pilot

Estonia's tourism authority publishes a **monthly**, CC BY 4.0 events export
through the national data portal for public and private reuse. The publisher is
Visit Estonia, the national tourism information system. The Agenda data is
selected, date-normalised and re-formatted. The release includes the attribution,
dataset and licence links and each event's organiser link.

- Publisher's guidance: https://puhkaeestis.ee/et/turismiprofessionaalile/mis-on-avaandmed-ja-milleks-me-neid-vajame
- Events distribution: https://andmed.eesti.ee/dataexplorer/?dataset=fb0052bc-1d2f-42e8-8399-5299ac756832&file=81d9b579-2863-4321-8d42-3da44b7184d6
- https://christmasmarket.ee/en/ confirms the Tallinn Christmas Market dates.
- https://tartukorraldab.ee/joululinn/uldinfo/ confirms Tartu Christmas City's dates and daily opening.

Run `node scripts/stage-estonia-open-events.mts > estonia-staged.json` off the
visitor path. The source URL is fixed in code, uses no credentials, and is capped
at 900 rows, 2 MB, and 15 seconds. Redirects, incomplete or malformed responses,
and material changes to approved events are rejected. Keep the last reviewed
artifact on any failure. Only copy a reviewed staged result into
`server/events/data/estonia-open.json` after comparing real event dates and
programme schedules. The existing weekly coverage job can generate a review
artifact without publishing or auto-committing it. The source can report both a
valid export and no approved change; these are different from no events.

The December 15 stage read 542 rows. In the full export, 93 Tallinn and 32 Tartu
rows met the city/address/date/link candidate schema after deduplication across
all available dates. These counts are **not** current event coverage. Only the
two in-scope listings independently corroborated by their organisers enter
the runtime artifact. Their confirmed continuous operating ranges are shown,
not specific underlying performances. Neither source nor app promises total
coverage. The artifact is retired after 35 days without renewed review and events
age out individually. No source descriptions, contact details, prices, or media
are persisted or returned. Other cities can use the open-data infrastructure
after a geographic and programme evidence check; no request-time city APIs,
site spiders, or protected feeds are involved.
