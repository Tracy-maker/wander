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
Keep road and transit validation separate. Never substitute a straight line for a real route.
Do not enable a paid AI/API fallback or a new account/card/subscription. Model availability
can change; retain the deterministic manual path. Confirm current plan and provider terms before
a genuine commercial launch; several current services are noncommercial or fair-use only.
Use bounded, cached witnesses, not repeated mass live requests.

Maintain early warnings for provider deprecation, quota failures and dependency advisories.
A healthy HTTP response is not a guarantee of valid, current data. Existing scheduled data
pipelines and rollback artifacts are retained. Current unresolved external limitations include
regional transit, live provider coverage, account-level billing proof and cross-device hardware
verification. Wide Wikimedia searches must remain low volume; current per-process fanout
may exceed the recommendation during a wide search.

## Release and rollback

Last approved production: `bd96ff8994449f376fe4fece6df80bdb78ed6f64`,
Vercel deployment `dpl_FzTH8p9s7CpEaYeLUh5NsMJLA1cM`, canonical domain
https://wander-liard.vercel.app. Verify the current deployment/alias and configuration before release.
Use one integrated Preview, complete the formal checks and review, then only after approval
merge into Main and promote a verified deployment. Preserve the existing release's routing
authorization for rollback. If a production regression occurs, restore the previously verified
deployment and matched server authorization, verify route safety and public alias, then revert
the relevant Git commit through a normal reviewed change. Do not force push or rewrite history.
