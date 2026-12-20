# Geoapify road fallback: isolated Preview runbook

Scope: `Tracy-maker/wander` → `quality/unified-remediation` only. The stable link is
[WanderWhiz Preview](https://wander-git-quality-unified-remediation-tracymakers-projects.vercel.app).
This code creates no resource/account and does not switch routing on. Do not add a payment
method, paid feature, paid tier, secondary account to evade limits, or production credentials.

## What the code does

- Keep configured regional engines (including Valhalla) first. For an uncovered road leg,
  graph outage, or unusable result, optionally call the native Geoapify Routing API from
  the same server endpoint. The separately approved existing global adapter is preserved.
  Transit continues to use its existing schedules and official passenger links only.
- Use the native walking/car profiles and an ordered route of up to 10 confirmed waypoints,
  with real network geometry, metres and seconds. No stop optimization, paid extras, fabricated
  geometry or fallback that changes a saved itinerary. Time is a planning estimate, not
  real-time traffic. No verified path means an external directions option, not success.
- Whole-day My Plan/Pip checks batch a wholly uncovered day once. A mixed day keeps regional
  and fallback evidence per leg. What If uses the same gateway with its existing bounded
  candidate/leg checks. Both providers are attributed beside the results that use them.
- No browser-to-Geoapify requests or customer names/draft bodies sent to the supplier. The
  server sends only coordinate pairs, travel mode, format and the query credential required
  by Geoapify; raw supplier errors, URLs, credentials and metering are not returned or logged.
  Exact successful responses are eligible for a short, process-local two-minute memory
  cache (48 entries). No shared CDN or persistent route-result storage. In-flight dedup
  uses an opaque digest plus a cross-instance short lock.
- Atomically reserve upper-bound **credits**, not requests, before opening the upstream
  connection. Basic Routing bills one credit per adjacent pair, plus one per full 500 km
  of returned road distance. A checked success settles against the documented formula.
  Failed/ambiguous requests retain the full reservation. Unavailable or stale ledger,
  missing configuration, midnight reconciliation, or budget exhaustion block new calls
  with no fallback spend. 429 or unavailable billing pauses further requests that day.
  A billed result above the verified reservation trips the persistent account stop.
  A global request-spacing guard is stricter than the Free plan’s 5 requests/s.

## Activation gates: all required

1. Owner adds **`GEOAPIFY_API_KEY`** as a sensitive server variable on this exact Preview
   branch in the existing Vercel project, not to Production/Development, source, or chat.
   This uses a Free account with no payment method. Verify account daily usage is zero
   before initialization and that all projects/keys on that account are exclusive to this
   limiter. A separate key on an already shared account does not isolate the daily budget.
2. Verify an existing or separately approved **Free, no-card, single-primary** Upstash Redis
   database. No storage has been provisioned. Use Preview-only `GEOAPIFY_QUOTA_REDIS_URL`,
   `GEOAPIFY_QUOTA_REDIS_TOKEN`, a stable `GEOAPIFY_QUOTA_ACCOUNT` slug, and
   `GEOAPIFY_QUOTA_EXCLUSIVE_ACCOUNT=true` only after verification. Eviction must be off.
   The stable ledger was provisioned with a **locked pending-verification-v1** marker.
   It grants no permits. Never replay an unconditional initialization or reset a live,
   missing, expired or ambiguous counter. Only after documenting verified account
   exclusivity, zero current UTC-day usage, Free/no-card and no eviction, and resolving
   gate 3, an operator may atomically promote the existing verified empty pending
   marker to `exclusive-free-v1` without altering counters. Do not use replicas,
   change the stable account slug or restore stale quota data. A missing state or
   exhausted Redis Free allowance must stop new provider calls.
3. Obtain an authoritative hard upper bound on the **returned billable route distance
   per leg**, including how failed/malformed requests are metered, separately for walk
   and drive. Public Geoapify profile limits are for straight-line waypoint separation,
   which their documentation explicitly says can be smaller than the returned distance;
   they are not suitable for budgeting. Do not invent values or substitute typical route
   lengths. Set `GEOAPIFY_MAX_BILLABLE_WALK_LEG_METERS` and
   `GEOAPIFY_MAX_BILLABLE_DRIVE_LEG_METERS` only with documented vendor confirmation.
4. Once the above is confirmed, enable `GEOAPIFY_PREVIEW_ROUTING_ENABLED=true` for the
   same Preview branch. Confirm the coverage endpoint still publishes existing regions
   and offers only `geoapifyFallback.maxWaypoints` as a **capability**, not coverage.
   Before commissioning, verify the live Redis state and compare dashboard and reservations
   on a small, isolated public-point panel. Remove the enable flag if an assumption fails.
   Never reuse the valuable regional/production credentials on the new provider.

Sources: [routing and per-credit formula](https://apidocs.geoapify.com/docs/routing/),
[why input limits do not bound returned distance](https://apidocs.geoapify.com/how-to/routing/handle-unreachable-waypoints),
[Free plan and nearby attribution](https://www.geoapify.com/pricing/),
[Geoapify terms](https://www.geoapify.com/terms-and-conditions/),
[Upstash Redis Free policy](https://upstash.com/docs/redis/overall/billing),
[Redis eviction and persistence caveats](https://upstash.com/docs/redis/features/eviction).

## Hosted acceptance after activation

1. Freeze and publish the exact commit, branch alias, date, public pin coordinates, audited
   route modes, and prior regional baseline. Stratify uncovered Australian main cities
   first, then international hubs, ordinary destinations, suburbs, and cross-city drives.
   Rotate a seeded sample from North America, South America, Europe, Africa, Asia and
   Oceania without replacing empirical failures. Use walkable inner-city pairs for walking,
   long and short geographically meaningful pairs for drive, and one ordered 3–6-stop
   itinerary per sampled locality. Run the same cohorts on both candidates where possible.
2. Validate real provider, requested endpoints/order, positive distance/time, per-leg
   geometry and city-specific plausibility against independently visible local maps.
   Log route source/failure type and elapsed time without exposing provider URLs or keys.
   Test What If with a real feasible alternative (or document justified keep-original),
   compare its paths and time, then Apply/Undo on a throwaway guest trip. Check My Plan
   and Pip draft map, no change to the original trip on failures, no drawn synthetic gaps.
3. Report verified/sampled counts independently for walk, drive, complete ordered route
   and What If. Use before/after **settled** shared credit delta per isolated non-overlapping
   test trip, plus total reserved/uncertain amount and dashboard reconciliation, to compute
   average metered credits per trip. Do not treat settled reservations from failed or
   still-pending calls as measured charges. Keep failures in the denominator. Report
   manifest regions separately; do not extrapolate a small cohort to the 98% long-term
   target. Transit is an independent documented baseline and is not in this rollout.

Until the gates are met, routing remains off and simulated results do not count as hosted
coverage. Main and Production must remain untouched.

### Ledger and metering decision

- The existing trip/backup Firestore is not a quota database. Firestore
  transactions are atomic, but server authentication uses IAM rather than app
  security rules and competes for that database's Spark read/write limits. Do
  not mix quota writes or a new privileged server identity with traveler data.
  An isolated Spark project or an isolated Cloudflare Durable Object on a
  verified Workers Free account is technically possible, but needs its own
  access setup and acceptance. Do not repurpose Pip's AI runtime.
- The existing Upstash adapter is the shortest route to an isolated ledger
  if approved. The owner has since created the Sydney Free database. In [Upstash Console](https://console.upstash.com/), create one
  Redis database on Free with eviction off and no additional read regions.
  [Upstash Free](https://upstash.com/docs/redis/overall/billing) currently
  includes 1 database, 250 MB, 500,000 commands and 10 GB bandwidth per month.
  [Do not add a payment method](https://upstash.com/docs/redis/howto/upgrade-database):
  it can upgrade a free database. Enter the HTTPS REST URL and write-capable
  REST token as `GEOAPIFY_QUOTA_REDIS_URL` and `GEOAPIFY_QUOTA_REDIS_TOKEN`
  on the exact Preview branch only; the token must be a Vercel Secret. Do not
  paste credentials into a chat or GitHub. A short-lived trial DB is not a
  reliable daily ledger. Account exclusivity, initialization and enabling
  remain the separate steps above.
- **Vendor:** one base credit per consecutive pair and a credit per completed
  500 km actually returned, plus charges for selected extras, no extras requested
  by WanderWhiz. The 3,000-credit Free allowance is shared across the account;
  a soft limit or an after-the-fact Usage graph is not an admission guarantee.
  **WanderWhiz:** atomic reservation before dispatch, 2,850 ceiling, 150 credits
  deliberately unused as headroom, and no retries of provider calls. A small
  straight-line input is *not* a reliable upper bound on charged road length.
  Settle only accepted, measured responses. Retain the reservation on
  incomplete or uncertain responses. The cap notice appears only after the
  ledger confirms its daily stopping point, not on plain outages or
  temporary reservations.
- The alternative to a provider-confirmed returned-distance upper bound is a
  verified vendor-side **account-wide hard admission cap at 2,850** that
  considers the entire next route's cost and concurrent requests before
  admitting any charge. This was not found in public documentation. If it
  exists, verify semantics before revisiting the gate; no estimate or headroom
  alone substitutes for either assurance. Until then, do not enable the flag.
- First approved Preview smoke: only two known public pins less than 2 km
  apart (a project pilot input limit, never a billing bound), one request at
  a time, no extras, and an isolated no-card Free account. Check expected vs
  reserved and charged credits, route geometry and observed dashboard
  before expanding to another pair. The [official no-registration playground](https://apidocs.geoapify.com/playground/routing/)
  can show sample route behavior without the Preview project's key, but it
  proves neither the integrated quota protection nor the Preview account's
  actual charge. Never use it for application traffic.

### Hosted Redis acceptance (2026-12-20)

Both Upstash secrets are scoped to the exact Preview branch; no values inspected. The authorized Vercel build of `7ca5bcdd` ran the production quota adapter with two independent clients sharing a disposable Redis fixture. It verified PING/TIME, one permit granted for two concurrent 2-credit requests at 2,848, settlement/refund and rejection of replay, and confirmed denial after 2,850 settled credits. The disposable namespace was removed. The operational hash was created once under the stable slug `wanderwhiz-quota` in pending state, without TTL set by the app, and was not approved for routing. The temporary verification flag is disabled; the probe is build-only and has no public endpoint. No Geoapify requests were issued. The Preview-wide API key does not override the exact branch's existing key; do not delete it without confirming no other Preview uses it. Existing Valhalla remains unchanged.
