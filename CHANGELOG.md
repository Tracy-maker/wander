# WanderWhiz change log

Record date, SHA/PR and affects/does not affect, acceptance evidence, limitations and deployment state for each material change. Existing evidence and operational records remain in docs. “Preview” is not “released.”

## Unreleased — Beta 7 final closure candidate

- Lazy-load tool routes and map resources; cancel hidden obsolete map/What If work and coalesce identical in-flight weather requests.
- Validate real road and transit data before display, preserve the route quota ledger, and reject a stale cross-tab spending insertion when capacity is reached.
- Update Ticket Fairy pagination completeness, API attribution and environment examples; add the provider lifecycle and maintenance records.
- Update Firebase within its existing major version to address older authentication and transitive security issues; remaining dependency advisories require review, not a claim of complete remediation.
- Add boundary/regression coverage without changing the confirmed page designs or adding services. Release remains pending final acceptance.

## Released — Beta 7 · 22 December 2026

Production revision: `d79d2f38e6d9d484894b90f301e868960ec9b135` (maintenance and interactive 3D Earth). The canonical production domain was verified after release. This is still Beta 7; it is not a claim that the entire product has reached Release Candidate quality.

- Added interactive optional World Clock globe with day/night texture mapping, known-city selection, accessible 2D fallback and reduced motion behavior. NASA images are historical illustrations, not a live camera.
- Consolidated travel UI and maintainability while protecting existing My Trip, What If, maps, spending, account and Explore workflows.
- Moved sixteen approved decorative photographs to versioned public Firebase Hosting references; preserved critical same-origin artwork, verified hashes and neutral failure states.
- Retained free-provider and account boundaries. No new paid tier or unrestricted API authorization was introduced by this release.
- The pre-release integration record in `MASTER_TASK_LIST.md` contains exact local test results and known limitations. Local/browser simulations are not equivalent to genuine cross-device or production-provider acceptance. Keep earlier releases and immutable artwork for rollback.

## Historical unreleased plan — unified remediation

- Treat stable main and its production alias as separate cross-checked baselines. Keep prior production behavior protected; no deployment or promotion is authorized.
- Add and agree on one durable cross-product requirements, protected-capability, design, data and acceptance entry point.
- Reconcile quality-integration #157 and main-based My Trip #158 in the isolated candidate; the input branch checks do not count as combined evidence. Explore and stays work is separate until tested and integrated. What If and hosted provider limitations remain open; check the acceptance dossier before publishing any summary.
