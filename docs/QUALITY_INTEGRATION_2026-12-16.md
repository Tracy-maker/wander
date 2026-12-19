# Quality integration test line

This is an isolated engineering test branch, not a release branch. The production baseline remains `47a441dec15d382ec2380bd5b59d336269e52435`. Do not merge or promote on the strength of this branch.

| Layer | Input and preserved evidence |
| --- | --- |
| #154 | `202c6267fffa71a0e16c91e3330bf347c5044d3d`: stale same-ID restore guard, lazy-page focus, city cache recovery, Mexico national holidays, Python sparse date audit. |
| #155 | `d24c57660c8bbdad6079aea7234567d4fc45a544`, plus isolated fix `875dd2c6f7302a1e05a909eabc9b98f9ad766713`: two local replay shapes tested, not a proof that a hosted default branch scheduler can do the next run. |
| #156 | `fb7c2f3b8a3599b626b99c326208009bcdb6834b`, plus isolated fixes `7f52344a63d143ed17c64b6d24c0ebe071eb8bea` and `ffe37487f383b5f35def39c322c708a277a1810d`: inline map region, real fullscreen semantics, verified desktop drag and city-scoped search. |

Local combined result: 408 unit/server tests, 9 Python coverage tests and 35 focused Chromium regressions passed. Existing application source checks, build, runtime target and browser evidence remain distinct. Provider health and the whole CI matrix remain separate gates. No live new provider, AI, or real Firebase activity was triggered by these tests.

Not combined: active main-based My Trip reconstruction / #153, unresolved #145 Agenda conflict, #146 → #147, and unmatched #148 / #149 behaviors. Reconcile their actual behavior and tests, not filenames or branch labels. In particular, include the stale same-ID restore guard only once. All production domains, environment credentials and data remain unchanged.
