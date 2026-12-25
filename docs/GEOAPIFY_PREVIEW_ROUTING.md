# Geoapify road fallback: isolated Preview runbook

Historical pilot scope: `Tracy-maker/wander` → `quality/unified-remediation` only. The stable link is
[WanderWhiz Preview](https://wander-git-quality-unified-remediation-tracymakers-projects.vercel.app).
The historical pilot is finished and the current approved Main release is already active. This runbook is retained as historical acceptance and recovery guidance; ordinary Vercel builds now perform compilation only, and must never invoke the historical pilot/probe. The manually gated probe operates only on disposable Redis fixtures and cannot create or alter the live ledger. Do not add a payment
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
- Atomically reserve provisional **credits**, not request counts, before opening the
  upstream connection. Basic routing bills one credit per adjacent pair plus one per
  full 500 km of returned road distance. A verifiable response settles using that
  formula, even if its geometry is unsuitable for display. An ordinary unknown road charge retains the estimate plus a 50-credit conservative risk debit and opens a bounded 30/120/600-second cooldown; this debit is not a supplier receipt. Severe integrity, authorization, missing-ticket, cross-day or unacknowledged-write conditions fail closed for reconciliation. Geoapify is not called
  when the shared ledger is unavailable. A known abnormal result is booked and paused
  atomically. The request spacing is stricter than the Free plan’s 5 requests/s.

## Activation gates: Preview only

1. Verify the Geoapify account is on Free, without a payment method or paid
   subscriptions, and that no other project, key or client on the account can
   consume daily allowance outside this shared ledger. Confirm the current
   UTC-day dashboard baseline across the account, not just one API key, using
   **Usage & statistics**. A duplicate Vercel variable is not proof of use.
2. The no-card Sydney Upstash Free primary is already provisioned and the
   existing durable hash `{wanderwhiz:geoapify:wanderwhiz-quota}:state:v1`
   is locked. Do not overwrite it or reset credits. Keep eviction off; keep
   both Redis secrets and the API key server-only and branch-scoped. Only a
   verified first pilot with an unused ledger may atomically promote the pending approval
   marker; it never resets an existing counter.
3. The owner adopted an **admission stop**, not a guarantee about the final
   charge of an already-dispatched call. The original pilot policy used a
   2,700-credit conservative band; the Dec 23 owner clarification supersedes
   it for public routing: never reserve across 2,850, regardless of city or request shape.
   Estimates are provisional; settle the observed charge even when higher
   than expected, then stop pending review. The 150-credit headroom is not for
   intentional use. Ordinary unknown road charges retain the reservation and risk debit and cool down; severe or inconsistent ledger evidence requires manual reconciliation. Never assume a timeout is free or reset an unresolved pending state at midnight. The provider does not supply a verified distance
   ceiling, and input constraints are not billing ceilings.
4. For the first **at most ten** attempts, leave general fallback disabled.
   The historical Preview-only pilot runner was originally build-driven; a future separately approved manual run would still require one exact commit, verified
   `GEOAPIFY_FREE_ACCOUNT_CONFIRMED` and account exclusivity, on one UTC date.
   Set `GEOAPIFY_PILOT_BUILD_SHA`, `GEOAPIFY_PILOT_STEP` (1–10),
   `GEOAPIFY_PILOT_UTC_DATE`, `GEOAPIFY_PILOT_PUBLIC_PINS` (two confirmed public
   coordinate pairs at most 2 km apart), and `GEOAPIFY_PILOT_OBSERVED_CREDITS`
   (accountwide total at last confirmed dashboard reading).
   Enable only `GEOAPIFY_PREVIEW_PILOT_ENABLED` on the exact branch. Every run
   accepts only the next stored attempt, no automatic supplier retries;
   a repeated deployment cannot spend the same step twice. First step expects
   a confirmed zero or explicitly approved single pre-pilot geocoding credit. After each step, compare provider dashboard
   credits to the recorded settlement before setting the next step.
   If the dashboard is delayed, stop and wait; numbers calculated from route
   response are not dashboard confirmation. If any assumption fails, disable
   the pilot.
5. After all ten requests are independently reconciled (ten Routing credits
   and the one opening Geocoding credit for this pilot), verify the no-card
   Free plan and Redis guardrails and enable the general fallback for signed-in
   users of the existing protected Preview. Turn off
   `GEOAPIFY_PREVIEW_PILOT_ENABLED` and set `GEOAPIFY_PILOT_RECONCILED`
   and `GEOAPIFY_PREVIEW_ROUTING_ENABLED` only on the
   `quality/unified-remediation` branch. Use core route, integration and safety
   regression as the release gate. Global geographic sampling is maintenance,
   not a prerequisite to Preview access. Do not enable Production or weaken
   Vercel protection.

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

Until the gates are met, the new Geoapify fallback remains off and simulated results do not count as hosted
coverage. Main and Production must remain untouched.

### Current acceptance scope

The pilot order is Sydney, Brisbane, Osaka, London and Paris, walking then driving
in each city. These are ten short two-pin measurements, not a multi-stop or global
coverage measurement. Record route geometry and distance with its attribution, the
formula estimate and the authoritative dashboard delta separately. Treat an incomplete
pilot as incomplete. No more than ten attempts before review and no public fallback
during those tests. Real multi-stop acceptance and My Plan, What If and Pip are
subsequent to the reconciled pilot; retain mock results separately.

### Hosted Redis acceptance (2026-12-20)

Both Upstash secrets are scoped to the exact Preview branch; no values inspected. The authorized Vercel build of `7ca5bcdd` ran the production quota adapter with two independent clients sharing a disposable Redis fixture. It verified PING/TIME, one permit granted for two concurrent 2-credit requests at 2,848, settlement/refund and rejection of replay, and confirmed denial after 2,850 settled credits. The disposable namespace was removed. The operational hash was created once under the stable slug `wanderwhiz-quota` in pending state, without TTL set by the app, and was not approved for routing. The temporary verification flag is disabled; the historical probe had no public endpoint; it is now excluded from builds and restricted to disposable fixtures. No Geoapify requests were issued. The Preview-wide API key does not override the exact branch's existing key; do not delete it without confirming no other Preview uses it. Existing Valhalla remains unchanged.

### One-deployment control for attempts 8–10

The isolated control in `api/geoapify-pilot-control.mjs` supersedes build-driven dispatch for steps 8–10 on Dec 20 UTC only. Configure the exact Preview commit and three per-step permit digests (never the raw codes); leave the build step keyed to the previous commit so a build cannot dispatch. Use the existing authenticated unified Preview alias. The control accepts only the three fixed public short pairs and the exact independently observed dashboard split, one at a time. The same Redis-backed route runner still validates the UTC day, the previous attempt, pending reservations, actual settled use and persistent stops. Use the owner-approved automated dashboard check before each POST, never retry a submitted attempt, and wait for the vendor total before advancing. Normal visitor fallback remains off. No Production or other branch can execute the control. After the pilot, remove the temporary control flags and destroy unused local permits. Apply the distinct Preview user release gate above; normal fallback must remain off only until that gate is satisfied. The control expires automatically at UTC day-end.

### Production checklist (preparation only; default off)

Preview testing and a Preview promotion do **not** authorize Production routing.
No Production setting is changed by this change. After explicit owner approval,
use a trusted Vercel **Production** build from **main** and pin
`GEOAPIFY_PRODUCTION_RELEASE_SHA` to that exact Git SHA. Set the two
Production-only flags `GEOAPIFY_PRODUCTION_ROUTING_ENABLED` and
`GEOAPIFY_PRODUCTION_LEDGER_VERIFIED` only after verifying the existing
Geoapify Free account incurs no overage and has no payment method; all
account-wide usage for the UTC day reconciles, no reservation is pending, and
the shared ledger is not stopped. Use the very same account/key and primary
Upstash ledger as Preview, under the existing `wanderwhiz-quota` namespace.
Pin `GEOAPIFY_PRODUCTION_SHARED_LEDGER_ORIGIN` to the independently checked
Preview ledger HTTPS origin (no path);
do not copy into a different database, start a second quota, or reset the day.
Keep secrets server-only and neither pilot nor Preview switches in Production.
Confirm the privacy notice accurately describes routing coordinates sent to the
provider. Do not assign the public domain until the exact staged build, quota
state, source attribution and retained regional routes are verified.

The single 95% stop applies to **new reservations**; a long detour may
still exceed a reservation and stop subsequent requests for reconciliation.
The no-overage Free account remains the financial backstop. If any approval,
plan, ledger or environment evidence is missing, leave Production Geoapify
off; existing regional routing still works. For rollback, return the public
alias to the verified previous Production deployment and disable new routing
on further builds; do not modify or restore the quota ledger or user data.

## Branch onboarding: independent, exact environment approvals

A branch created from a working commit does not inherit another branch's service grants. Do not copy production settings into Preview or use a preview-wide approval. Use the existing provider account only where the applicable scoped secret can be linked without exposing it. Leave a service off when its isolation, free entitlement or account-wide ledger cannot be verified.

| Service | Exact preview setup and boundary |
| --- | --- |
| Geoapify Walk/Drive | In **Vercel Preview scoped to the exact Git branch**, set `GEOAPIFY_APPROVED_PREVIEW_REF` to that literal ref. The branch also needs confirmed Free status and exclusive quota accounting, the same `wanderwhiz-quota` Redis ledger, a matching verified Preview ledger origin, enabled routing, and an already reconciled account. A key alone, a missing ref/token, a mismatched origin, wildcard or comma list cannot allow routing. This grant never starts a new pilot or Transit. The separate historical pilot/reconciliation flow stays scoped to its original branch. The production release SHA, ledger proof and 95% stop rule remain mandatory. |
| Trusted regional road service | An existing approved regional endpoint can use `ROUTE_ESTIMATE_APPROVED_PREVIEW_REF` for one Preview ref. Keep the exact trusted origin, dedicated route credential and target-side OIDC policy. An origin check still applies. This does not activate shared pilot footprints or add hosted regions. |
| Pip | Use `PIP_APPROVED_PREVIEW_REF` for one Preview ref, with existing `AGENT_ENABLED` and an allowlisted free OpenRouter model/key. Existing designated previews retain compatibility only when no explicit ref override is present. Wrong ref, wildcard or disabled switch does not call a model. The optional itinerary-model override is separate; no Cloudflare activation is included. Use the same-origin default, not a production endpoint override. |
| Firebase | No Git-ref gate in application logic. Set isolated Preview project/app/auth metadata, production comparison metadata and the intended preview sync/workspace/stay flags. Verify the isolated Spark project's rules and exact preview auth hostname before allowing test users; confusing production Firebase and Preview fails closed. |
| Events / other data | Reviewed/static and public sources continue without a Git-ref check. Ticketmaster needs independently verified, narrowly scoped entitlement; the readiness script flags key presence, not permission or quota. Weather/FX/public lookup have no newly added keys. The unverified metered discovery provider remains off. |

Run `npm run check:preview-services -- --require=geoapify,pip,firebase` **inside the target's already provided Preview environment**, requiring only the services intended for that branch. It reports booleans and does not print any variable values or make a network request. Omit `--require` for a non-blocking inventory; production/invalid targets are rejected. Configuration readiness is not an actual provider request, Firebase login, verified budget or rollout. Test fixtures first; only perform bounded live verification after the account and quotas are independently confirmed.

Vercel branch-scoped write-only Secrets cannot be recovered from old deployments or copied by this checklist. Do not move an old grant or widen a Redis/API token's scope to make a new branch pass. Leave the new provider disabled if the platform cannot link the existing grant without changing scope; do not ask the owner to open another account.

### Metered route gaps (Dec 22 incident)
A paid-in-credits but unusable route response whose mode, per-hop and total billing evidence reconciles within the existing reserve is a data gap, not a verified journey. Keep the entire reserve booked for such a response (including indexed partial routes), do not return fabricated geometry or a full-day duration, and do not disable unrelated routes solely because an entrance cannot be routed. At the time of the Dec 22 incident, unknown billing, supplier errors, actual over-reservation, pilot anomalies, failed settlement and UTC-boundary uncertainty required a manual hard stop. The historical incident ledger must not be reset by a deployment. All account-wide admission, serial concurrency and 2700/2850 thresholds remain unchanged. Log only category, mode, leg count and aggregate reservation/settlement outcomes for operator debugging; never log stop coordinates, raw supplier payloads, keys, fingerprints, or user identifiers. A stopped ledger may only be manually reconciled with current all-key supplier evidence and no outstanding reservation; never decrease booked usage or clear a pending unknown result as part of a release.

### Owner-approved Dec 23 availability-first road routing policy

Geoapify confirmed by email (Dec 19, 2026) that the Free account has no
payment or automatic paid conversion, no overage charges, and normally
refuses later requests with HTTP 429 until UTC reset; its free limit is
soft and can occasionally be exceeded. [Geoapify's public FAQ](https://www.geoapify.com/get-started-with-maps-api/)
also confirms the Free plan has no automatic paid subscription. Neither
statement guarantees precise request-level credit receipts or a configurable
hard supplier cap. Per the owner’s subsequent Dec 23 clarification, 2850
(95%) is the single **account-wide local conservative estimated threshold**,
not a guaranteed exact supplier usage
ceiling. Do not change the plan, create more accounts/projects, open payment
details, or enable a paid endpoint.

Before a normal native road dispatch the existing shared Redis ledger must
allow the base estimated reserve **plus 50 credits of additional risk
headroom** under the same 2850 threshold for all public road requests. Only the original
base is pending during the call. Verified billing is settled as before,
including full base reserve for a metered geometry gap; never present
unverified geometry or a whole-day total. Unknown billing for an actually
dispatched road call, including ordinary unreachable-input, timeout,
rate-limit or temporary upstream failure, keeps the full base reserve and
adds the pre-admitted 50-credit conservative risk charge. This is an
estimate, never reported as actual vendor credits. The valid owner receipt,
exact original reserve and risk allowance, pending state, and current UTC
day must all reconcile atomically before clearing pending. No new request,
retry, refund, or fake route is created by the settlement.

**Dec 25 route-specific rejection maintenance.** A supplier HTTP 400 with
an already recognized documented path rejection (no nearby suitable edge,
no connection, or distance limit) is not treated as proof of an
account-wide outage. The same owner-checked settlement still books the
entire estimate plus 50-credit risk debit and preserves all 2850 admission
rules. Only after affirmative settlement, an exact road-mode/ordered-point
fingerprint receives a 120-second negative marker in the existing, expiring
Redis flight key. The same route is not dispatched during that interval,
including a changed planned departure time. Other routes/modes remain
eligible. No coordinate, address or raw supplier message is added to Redis;
no automatic retry, segment fan-out, guessed waypoint, or geometry is
published. A cross-UTC, failed, or ambiguous settlement still fails closed.
Opaque 400s and other uncertain errors retain the original global cooldown.

For all other uncertain outcomes, use Redis TIME and the shared state to block other calls for 30 seconds,
120 seconds, then a maximum 600 seconds for clustered uncertain outcomes
within ten minutes. Generic HTTP 429 is also a bounded temporary cooldown; it
can mean throttling rather than proven daily exhaustion. Previous
deployments understand stopped=1 and also refuse all admission during the
same-day circuit; only the new checked script can reopen its own expired
temporary stop. A per-day bounded local estimate may conservatively stop
earlier than Geoapify. Confirmed over-reservation, invalid credentials,
payment/configuration failures, unexpected client errors, experimental
Transit uncertainty, controlled pilot uncertainty, cross-UTC unknown
outcomes and ambiguous Redis writes remain fail-closed. A lost acknowledgement
must not trigger a second settlement or supplier call. Existing stopped=2
ledgers never reopen automatically at midnight.

Incident migration is a separate operator action, not API/build behavior. The offline command builder `scripts/geoapify-availability-migration.mjs` does not connect to Redis, read secrets, or execute commands. It requires a fresh exact private snapshot and explicit operator-reviewed evidence:
review the exclusive no-overage Free account, all project/key/API date
observations and absence of any outstanding worker/receipt. Statistics may
lag; archive observed values explicitly as *not final*. Require separate
operator approval and atomically compare the entire exact suspended historical
state, save its original pending reservation and observations in durable
private same-slot archive keys, carry **every** previously booked credit
plus the 50-credit risk charge into the current day, and clear pending only
in that transaction. Reject changed state, unexplained current-day usage,
stale evidence, non-exclusive account, existing archive/ticket, or a cap
violation. Never perform a reset, decrease booked usage, expose private
receipt IDs or run migration from a deployment. Confirm new compatible
code/settings before any such operation; after any uncertain response,
read back state and archive, never retry blindly.
