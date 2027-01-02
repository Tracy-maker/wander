# Beta 7 maintenance handoff

The project is now in stabilization, not feature expansion. Preserve the established design system,
travel flows, shared provider budget and security boundaries. Production remains the explicitly
approved release until an independent Preview is accepted.

## Verify locally and in CI

Use the Node version and exact lockfile specified by `package.json` and CI. Run `npm ci`,
`npm run typecheck`, `npm run test:unit`, `npm run build`,
`node scripts/client-performance-budget.mts`, and browser regression against a local build.
Run Firestore Emulator rules and multi-session sync tests with isolated synthetic data. Never seed
or modify real users' data. The GitHub verification workflow runs the formal release checks.
Use focused tests during development and the full gate for release; no routine live provider
requests on builds. Browser emulation is not equivalent to a physical phone.

## Data and external services

See [API lifecycle inventory](API_LIFECYCLE_INVENTORY.md) and [privacy](DATA_PRIVACY.md).
Maintain the exact approved branch/SHA-scoped routing configuration; preserve the shared Redis
reservation/settlement ledger, deduplication and 95% stop (2,850 of 3,000 daily credits).
Validate Walk and Drive only. Public Transit routing was retired by owner decision on 30 December 2026; preserve historical transport notes and expenses and reject stale transit routing requests before any provider call. Never substitute a straight line for a real route.
Do not enable a paid AI/API fallback or a new account/card/subscription. Model availability
can change; retain the deterministic manual path. Confirm current plan and provider terms before
a genuine commercial launch; several current services are noncommercial or fair-use only.
Use bounded, cached witnesses, not repeated mass live requests.

Maintain early warnings for provider deprecation, quota failures and dependency advisories.
A healthy HTTP response is not a guarantee of valid, current data. Existing scheduled data
pipelines and rollback artifacts are retained. Current unresolved external limitations include source expiry, live road and event provider coverage, account-level billing proof and cross-device hardware verification. The three former transit witnesses are historical only; do not restart transit tests under Feature Freeze. Wide Wikimedia searches must remain low volume; current per-process fanout
may exceed the recommendation during a wide search.

## Release and rollback

Historical public alias checkpoint (29 Dec, guide-only release): `041735bb61b531a54ed8260d3cf298c2fece7d4b`,
Vercel deployment `dpl_9AveUKjZdHshYk1hmbfTgDYiJXjv`, canonical domain
https://wander-liard.vercel.app. Preserve previous rollback `dpl_9Brs8mjyQYNTz7UkXZeWcdMbRZfJ` (`4dc36e4`); verify both plus exact authorization before release. Guide approval was limited to that release and is not proof of a full live-service acceptance. Current exact Main reference is b7ea7ddd (2 January 2027 AEDT); recheck the actual live deployment and rollback, rather than assuming either historical ID still owns the alias.
Use one integrated Preview, complete the formal checks and review, then only after approval
merge into Main and promote a verified deployment. Preserve the existing release's routing
authorization for rollback. If a production regression occurs, restore the previously verified
deployment and matched server authorization, verify route safety and public alias, then revert
the relevant Git commit through a normal reviewed change. Do not force push or rewrite history.

## Feature Freeze — 25 December 2026 AEDT

Retain 912c281 / dpl_D6mQMK1fBGZqxrTN9t6H8xbR5z4C as a known-good app rollback in addition to current Main and exact authorization. No router graph rebuild under the Stage A metadata-only approval. Actual Hobby Deployment Storage was 8.73/10 GB, including all team projects. Eight explicitly approved stale duplicate app deployments were removed; usage can lag/during restore retention. Do not infer capacity released or delete other deployments. Historical GTFS catalogue evidence remains read-only; do not rebuild or refresh retired public transit graphs. Keep lightweight workflow summaries, no bulk input uploads. Home first-screen CTA Pending User Validation (no redesign), physical devices and complete accessibility certification Not Verified. Triage confirmed high-impact defects, separate external limits from failures, use targeted fixtures then a single unified CI/Preview and controlled Production smoke. No paid API, new tokens or production-user data tests.

## Final design review exception (26 December 2026 AEDT)

The owner approved one final task-first UI/UX and information-architecture pass on the existing Beta 7 production baseline (73fe1ba204da1ab14c3e5769cd49bf819ce6fe28), with no new product functionality or providers. The visual design is not authorization to publish production. Keep the integrated preview and full regression evidence, then require explicit release confirmation. After release return to Feature Freeze: no discretionary redesigns, no new page/feature expansion, preserve underlying route, budget, sync, historical record, AI and quota controls, and fix verified real defects only.

27 December owner correction: restore the pre-review Home from 73fe1ba, preserving all other final review changes. Re-run the existing Home and cross-page gates before the same preview is presented again; do not publish without approval.

## P0 Make a trip — 27 December 2026 AEDT

The owner reported that automatic planning could save an empty trip and lose the selected remote city identity. Preserve the chosen city's validated coordinates, provider ID, region, country and zone in the portable trip; old records remain readable. Manual review permits open days. The visible automatic action starts the existing rule-based planner, previews real sourced, distinct stops, and cannot save an empty generated plan. Booking, price, opening-hours and routing evidence remain independent. Reuse the bounded listings/weather/events gateway; one event range (up to 31 days), ignore stale or unverified events. No background routing or model call: check actual routes explicitly through existing Show route and quota protection. Never infer missing prices. Decide later is the default; free activities only concerns admission, not meals, lodging or transport. An explicitly entered amount of zero is distinct from an unknown/cleared budget. Budget changes never rewrite stops or actual receipts. Owner authorizes formal release only on genuine preview workflow and full CI acceptance.

### Global travel integrity extension (same P0, same branch)
Owner requested full business-data integrity before any release. The confirmed, validated portable destination identity wins over device-only city caches in My Plan, Favorites, Explore, Agenda/Weather, What If and Accommodation. A legacy cached city may be recovered only when it strictly matches the saved destination; it must never override a confirmed restored city. Explicitly selected departure identity is optional, validated against the origin label and included in portable/cloud/device backup. Do not infer missing coordinates or time zones. Draft date editing preserves title, selected city, original currency, scoped budget, party, preferences and available stops; removed date stops remain recoverable in original draft. Recheck stale local drafts and upload/download confirmations. Guided rule fallback produces a review automatically and a no-named-stop draft can only be saved as an explicitly manual plan. Use known free admission and real category targets, never invent prices. Actual expense ledger, accommodation extension, Firestore rules, quotas, route and AI configuration remain independent and unchanged. Acceptance requires exact branch CI, real preview journeys, cross-device emulator checks and explicit disclosure of physical-device/provider gaps. No Main merge for the previous candidate.

## Mandatory P0 release governance (27 December 2026 AEDT)

[Regression prevention and production release gate](RELEASE-GOVERNANCE.md) supersedes any earlier release instruction that equates CI, READY, or page display with acceptance. Feature freeze remains. Capture actual branch/production configuration and impact analysis before every merge, then stage only, pin exact approved Main, run the configuration gate, record genuine end-to-end business and complete multi-stop Walk/Drive evidence, run the evidence gate, and only then explicitly assign the existing production alias. Preserve security and the shared free quota. Do not move historical write-only Preview grants or widen authorization. An unverified release remains staged; no customer data manipulation or paid service.

## Final Feature Freeze — 29 December 2026 AEDT

Follow [the unified P0/P1 maintenance checklist](FINAL-FEATURE-FREEZE.md). Reuse existing verified fixes and the single unified branch; address concrete failure paths, not feature expansion. Public Transit routing is retired: do not restore route controls, fallback provider queries or GTFS automation. External directions links are separate from verified in-app Walk/Drive routing. Keep event facts date/source-labelled, expire reviewed snapshots, and prefer sustainable authorized sources or official calendar links over continued manual snapshot maintenance. All previous quota, user-data and staged-release gates still apply.
