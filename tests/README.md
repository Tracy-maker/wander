# WanderWhiz QA Suite

Run the deterministic Node tests from the repository root:

```sh
npm run test:unit
```

For the browser regression suite, install the original project dependencies and build the actual React application:

```sh
npm ci
npm run build
npm install --prefix tests/browser --no-package-lock
(cd tests/browser && npx playwright install chromium)
npm run start:server
```

In a separate terminal run `npm run test:browser`. On Linux CI, install Chromium with `npx playwright install --with-deps chromium`. Browser tests target a local application and intercept third-party requests. They do not require live credentials or make real restaurant, weather or AI calls. Set `TEST_APP_URL` only to a loopback URL if a different local port is used.

The GitHub verification workflow runs the unit tests, the production build and the browser suite. The CI build enables the optional trip sync UI with synthetic public settings; the sync entry tests block outgoing website traffic and verify that opening the form does not contact Firestore or submit authentication requests. The workflow stores test reports as an artifact. A green mock-provider suite is not evidence of live external integration or production deployment.

To verify the checked-in Firestore trip-sync rules in a disposable project, use Java 21 and the Firebase CLI:

```sh
npm ci --prefix tests/firebase
npx --yes firebase-tools@14.27.0 emulators:exec --config firebase.emulator.json \
  --project demo-wanderwhiz-privacy --only firestore 'node --test tests/firebase/trip-sync-rules.test.mjs'
```

This uses fake users in a loopback emulator and does not read or change the rules running in production.

See [TEST-PLAN.md](TEST-PLAN.md) for manual acceptance and release criteria.
