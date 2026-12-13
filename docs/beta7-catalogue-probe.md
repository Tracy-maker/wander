# Beta 7 catalogue acquisition and evidence

From a development checkout only, run one bounded public scan by choosing a preset:

```sh
node scripts/collect-catalogue-quality.mts melbourne
# Other public presets: tokyo, osaka, rome.
node scripts/collect-catalogue-quality.mts rome --with-food
```

Pass `--with-food` for one additional bounded restaurant observation after Explore and Events. Optional: append `--write-samples NEW_DIRECTORY` to save `catalogue.jsonl` and `operations.jsonl` for the local dashboard. The directory must not already exist. The catalogue file contains only expected fields from the public sample, including public place/title and coordinates when present. Keep it local. The operations file records only the selected route timings and allowlisted outcomes; partial/stale, truncated or invalid responses are recorded as unverified rather than as successes. These are probe observations, not real user requests.

The operator-only command uses the existing attraction and event adapters and their configured providers. It runs a five-kilometre attraction search and a three-calendar-day event search around the selected fixed public city centre. It will not schedule itself, write remotely, expose a dashboard publicly, or send visitor queries/device locations. Read provider terms and use sparingly. Counts are the actually returned, already provider-normalized observations from this one scan; they are not production traffic estimates or provider-level completeness, and do not measure omissions before the provider adapter. Time measures elapsed time to obtain that route's snapshot, not the individual provider's response time. Fallback use, missing records, provider unavailability and malformed response are distinguished; empty samples have no completeness ratio. The date is local to the chosen city; selection scope is not independent verification of each venue's municipal boundary. The aggregate output also counts valid coordinates that fall beyond the nominal search radius; this detects distance outliers, not official city boundaries. Event repeats on different dates stay distinct; review duplicate candidates rather than automatically merging records at this stage.

The JSON response is aggregate only. It uses a closed list for source labels and reports coverage at source/snapshot level, drops arbitrary names and event URLs, and never prints raw errors. `observedAt` is the route retrieval time, not the upstream's own last-update time (`providerSourceUpdatedAt` remains null); cache fallback retains the original time. Existing event title/date/location/deduplication adapters are reused. Existing route shapes remain compatible, with optional additive `retrievedAt`/ `stale` fields. Partial event results remain visible and briefly cache for 30 seconds, but cannot overwrite the last complete cache entry. A 503 may use that bounded stale result until five minutes after the normal TTL, clearly tagged stale and partial for Events. Expired entries or invalid requests never become a stale success. Cache and fault state are per process, not shared storage.

The dashboard does not turn a single successful or unsuccessful observation into a percentage. A retry from Events rechecks the same date range and can reuse the short server cache; available same-month listings stay visible during the request, while switching cities or months does not reuse them.

There is no ongoing collection, historical archive, public operator dashboard, new provider, or paid service in this increment.

## Rome single-source finding (13–15 December 2026)

The same unauthenticated Ticket Fairy request used by the probe was reissued and returned a valid raw `data.events: []` before any WanderWhiz filtering. This is vendor coverage, not evidence that Rome had no events, and not a provider outage. The [official Roma Live calendar](https://turismoroma.it/it/romalive) separately lists public events in the sampled dates. For example, the [14–16 December calendar](https://turismoroma.it/it/daybydayall?field_periodo_08_value2%5Bvalue%5D%5Bdate%5D=12%2F14%2F2026&field_periodo_08_value%5Bvalue%5D%5Bdate%5D=12%2F16%2F2026&field_tipo_evento_tid=All) lists Herbie Hancock on 14 December.

The Events response now marks queries with just one configured source as single-source coverage, independent of whether that source was reachable. A successful empty feed no longer implies a city-wide count. Rome links to its real official calendar directly, including if the API is unreachable. The calendar is a link, not a newly connected feed: no event records were scraped, fabricated or imported. Ticketmaster is optional and was not part of the anonymous reproduction.
