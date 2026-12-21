# WanderWhiz release data checks

## Tooling boundaries
- React and client-side TypeScript remain the UI; Node/Vercel functions keep existing /api paths and response contracts.
- Keep Node Test, Playwright and GitHub Actions. A new full-site run must be green for the exact commit being released.
- Runtime schemas check Pip requests and imported/cloud device snapshots before those values reach the model or overwrite local storage. Domain rules (valid coordinates, dates, stop IDs, supported currency and backup allowlist) still apply.
- Keep OpenRouter as the first free route. The optional Cloudflare backup is eligible only for supported simple/draft requests, not authorization-sensitive or tool context. Do not enable an untested production provider. Both providers down must leave manual planning usable.
- Do not add Redis, Sentry, paid plans or new accounts as a side effect of this release. Decide on a shared cache or external monitoring only after measuring a specific problem.

## Data backup acceptance
1. Use a disposable, verified email test user in a Firebase emulator or an explicitly authorized isolated staging environment. Never use an actual trip or request an owner’s password, token or verification code.
2. Open two entirely separate browser profiles. On desktop seed a saved trip with original day and stop IDs. On phone seed one unrelated trip and a locally modified trip with the same ID as a second desktop item.
3. Back up on desktop. Sign into the same test account on phone. Nothing should move before the phone explicitly chooses **Copy missing trips**.
4. Copy once, checking the original IDs and phone edits. Copy again, checking that no item duplicates. The desktop’s original local copy, and the phone’s expenses and favorites, should be untouched.
5. Verify an unauthenticated client, an unverified owner and a different account cannot read the cloud snapshot. Deliberate full restore uses a different control; it asks for a fresh local copy before overwriting conflicting records. Reject foreign keys and invalid formats without writing anything.
6. Check one write failure, one offline device and an already-full device. The app must explain the outcome without silently replacing or clearing local travel records.
7. Record exact commit and target tested. An emulator validates behavior/rules, not the production project. Never treat a ready preview as proof of production provider settings.

## Privacy and recovery
- Backups are deliberate, owner-only copies, not automatic two-way synchronization. Keep live location, chat history and authentication information out of the snapshot.
- Log aggregate outcome and timing only where needed. No request bodies, email, destination descriptions, exact coordinates or credential values in monitoring.
- Run protected preflight with synthetic data before assigning the public alias. Verify the canonical deployment hash and key routes after promotion. Keep the last known-good deployment available.

To run the two-browser check without a real account, install the local test browser first and keep it outside the production dependency set:
```sh
npm ci
npm install --prefix tests/browser --no-package-lock
(cd tests/browser && npx playwright install chromium)
NODE_PATH="$PWD/tests/browser/node_modules" \
npx firebase-tools@14.27.0 emulators:exec --project demo-wander-cross-device \
  --config firebase.device-emulator.json --only auth,firestore \
  "node tests/firebase/device-copy.e2e.mjs"
```
The test builds an isolated loopback app, connects only to emulator hosts, and uses a fictional account. It does not add a production emulator setting.

## Structured cloud workspace
- The new workspace is opt-in and separately disabled until verified rules are installed. Do not enable `REACT_APP_TRIP_WORKSPACE_ENABLED` until the exact rules and a synthetic hosted account test pass.
- The legacy local format and manual backups remain. First connect builds a reviewed migration from the allowlisted local records; it does not automatically upload guest data. The v1 Firestore workspace stores trips, expenses, favorites, budgets, day links and progress separately under the verified owner.
- Account workspace writes use a transaction revision. Two-device non-overlapping changes merge; conflicting edits and remote deletions pause live sync for review. Review and opt in on the signed-in device first. When enabled for that same account and device, foreground application checks can resume on focus, page show, visibility and reconnect; they are not an always-on background process or offline queue. Sync pauses when review is needed after a conflict, remote deletion, or account change. A device currency preference does not replace another device's.
- Account data management can export the workspace. Removing cloud copies or sign-in requires an explicit phrase and password reauthentication. Existing local browser files are left in place. Keep the feature disabled in any target whose security rules or erasure path have not been verified. The workspace has a 350-record safety cap per account in this release; use the existing snapshot backup for larger local archives.

## Operator measurements
- `node scripts/client-performance-budget.mts` verifies unserved asset budgets. This is an artifact budget, not a benchmark of real user phones or a load test.
- `node scripts/operations-report.mts normalized-samples.jsonl` reads operator-supplied, sanitized JSON lines (for example, service `Pip`, outcome `ok`, elapsedMs `450`). It emits aggregate samples, outcomes, p50 and p95. Fields such as message text, email, coordinates and URLs are never included in the report. Missing provider token counts are unknown, not zero; coverage is reported. No external dashboard, replay, session tracking or automatic data export is installed.

## Isolated hosted previews
- Check the [Protected Capabilities List](./PROTECTED_CAPABILITIES.md) for entry points, exact evidence, and the distinction between a fixture and an external-service result.
- A Vercel Preview or staging/custom build cannot use the inherited Firebase browser configuration. Keep the baseline Firebase project ID and auth domain available **for comparison only**. Use a separate test project, and set the matching **public client** `REACT_APP_PREVIEW_FIREBASE_API_KEY`, `REACT_APP_PREVIEW_FIREBASE_PROJECT_ID`, `REACT_APP_PREVIEW_FIREBASE_AUTH_DOMAIN` and `REACT_APP_PREVIEW_FIREBASE_APP_ID` together, scoped to the preview branch; optional sender/bucket values are never inherited from production. Identical project IDs or auth domains and incomplete configuration fail closed. Production and local emulator builds continue to use their existing settings.
- Do not enable the two sync flags in Vercel until the team has verified that the separate project's Auth, Firestore rules and data belong only to synthetic testers. Use a stable authorized preview Auth domain and a synthetic mailbox if end-to-end real delivery is required. Missing hosted credentials are not proof of lost data; expose the account section with an explicit availability message. Never use a customer account to prove isolated testing.
- Do not copy route, AI or shared cloud credentials to make a comparison pass. Isolated routing requires a scoped provider deployment and read-only credential; a paid or live quota must not be needed for normal fixture runs. Test provider selection and failure behavior offline, and mark a live integration unavailable until a separate safe target is confirmed.
