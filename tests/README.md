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

The GitHub verification workflow runs the unit tests, the production build and the browser suite. It stores test reports as a workflow artifact. A green mock-provider suite is not evidence of live external integration or production deployment.

See [TEST-PLAN.md](TEST-PLAN.md) for manual acceptance and release criteria.
