# WanderWhiz API operations

## What the health route says

`GET /api/health` is a cheap liveness check. Both the local Node server and the packaged Vercel endpoint answer with HTTP 200 and `{ "ok": true, "status": "alive", "apiVersion": "1", "features": { … } }`. The API does **not** check credentials, user data, Firestore, AI, forecasts or any external service. `client-side` identifies manual trip planning; `not-checked` does not mean a feature is down or verified. The same failure is not promoted into site-wide maintenance. Check a failing feature separately. A liveness check is not evidence that the production build or sync is ready.

The non-AI API routes use `X-Wander-API-Version: 1`, including validation and provider failures, and keep their existing paths and `{message}` error bodies. Public success responses may add optional fields; incompatible changes need a separate version and a tested migration. The Pip endpoint keeps its existing contract.

## Outages without site-wide disruption

- Nearby providers are independent. A failed location name does not replace a selected city, block coordinate-based forecasts or prevent manual trip planning. A failed device currency lookup returns no guessed currency; select it manually. An unavailable secondary event feed may yield explicitly partial results.
- The server stops calling a provider briefly after three transient failures in 30 seconds, or immediately for a valid upstream `Retry-After` on a transient response. Retries are bounded independently: one eligible discovery GET retry only, within the original deadline; no repeated POST or 429. After a short cooldown, one real request may test recovery; health calls never do. Ordinary request/setup errors and caller aborts do not count as outages. This is per warm process and provider origin, not a circuit shared across Vercel instances or a substitute for provider quotas.
- Someone on an existing trip should still be able to open their browser's saved plan if a source fails. Use search or manual planning when the Pip or live-data panels are unavailable; do not state an unconfirmed location, currency or forecast.

## From checks to deployment

1. Use local fixtures and the Firebase emulator with fake accounts. Run `npm run typecheck`, `npm run test:unit`, `npm run build`, the browser regression suite, and the CI emulator tests. A browser build and packaged runtime test are different checks.
2. In Vercel Preview, match the candidate Git SHA to both passing GitHub verification jobs. Check `/api/health`; then check a real, non-personal synthetic destination on Explore, Events and Weather separately. Use fixture test accounts for any backup or sync proof. Verify both success and failure paths, no unwanted provider calls, and that no optional paid feature or billing upgrade is enabled. Configured secrets and Firebase rules must be verified in the intended environment only, not copied from chat or assumed from Preview.
3. If authorized, promote only the tested deployment to the existing production domain. Recheck that the production domain points to the intended SHA. Smoke-test health, opening a dated trip, manual city and currency selection, and available provider panels. Do not force failures or run repeated quota-consuming checks in production. Record the commit, preview/production outcome and any intentionally disabled integrations.
4. If production is broken, confirm impact and keep the failing build reference. Using the approved Vercel workflow, restore the last known-good production deployment/domain mapping and rerun the same smoke checks. Do not blindly revert live Firestore rules or schema after migration; explicitly verify compatibility and preserve user backups first. If no verified rollback artifact is available, leave the current known-good deployment pinned and report the blocker instead of using an untested replacement.

## Runtime counters without a tracking service

Set server-only `API_METRICS_ENABLED=true` to emit aggregate lines in existing runtime logs for `city-guide`, `discover`, `events`, and `trip-location`. Each line has a fixed route label, status category counts (including partial/degraded), and coarse latency-bucket counts. It never includes IP, URL, query, exact per-request time, headers, body, travel data, credentials, or upstream error text. Pip may emit its own separate summary under its documented setting. Keep both off when not operationally needed.

These counters batch after 20 responses or on the next response after a minute, whichever is first. Quiet or recycled instances may never emit their final partial batch; don't treat the logs as complete user analytics or a global SLA. Use the release log to note failure rate and response time changes visible in the data rather than claiming a guarantee.
