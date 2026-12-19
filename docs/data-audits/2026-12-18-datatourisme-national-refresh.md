# DATAtourisme national feed refresh (candidate)
One complete France export from the [official open-data catalogue](https://www.data.gouv.fr/datasets/donnees-touristiques-de-la-base-datatourisme) was processed with the existing streaming validator, no city-specific code. Licence Ouverte 2.0 is unchanged. HTTPS object reported Last-Modified 17 December 2026, but the catalogue listed the pinned JSON-LD revision as 10 December. This is a manually inspected one-off export, not a catalogue freshness override or proof of reliable automatic refresh. Size: 89,407,857 bytes. Gzip/JSON graph read through EOF; SHA-256 `85568c6208d5ebfe289808c365e4be0e1261d6a3189606d8551a61487ebc17d1`.

The same local validation date (18 December) gives 23 still-eligible existing rows → 28 eligible rows, all in distinct municipalities. Four former rows had already elapsed, all 23 still-future/current rows were retained. The same offline adapter, checked against matching city names, pins and exact local dates, gives:
- Aurignac, 20 December: 0 → 1
- Aspet, 22 December: 0 → 1
- Pennedepie, 25 December: 0 → 1 (also corroborated by the [local tourism office listing](https://www.ot-honfleur.fr/agenda/brunch-de-noel-les-jardins-de-coppelia/))
- Moyenmoutier, 28 December: 0 → 1
- Saint-Setiers, 31 January: 0 → 1

These are source-backed candidate rows, not independent organizer checks for every listing or estimated nationwide completeness. Matching and exact-date tests re-use the existing Agenda gateway. The same five exact-coordinate/date API requests returned zero listings on the fixed Preview at `47ddae15`, then one matched DATAtourisme record each at `ed085937` (HTTP 200, 5/5 usable). This is fixed-cohort Preview evidence, not an estimate of nationwide completeness, and no production change was made.
