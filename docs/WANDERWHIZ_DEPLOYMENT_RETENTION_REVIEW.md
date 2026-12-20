# Deployment retention review (2026-12-20)

Read-only snapshot for the user's approval boundary. **No deployments or environment
variables were deleted, edited, promoted or rebound by the cleanup.**

- Before cleanup: 581 app deployment records (458 Preview, 123 Production), plus 18
  deployment records across 5 route-service projects. Total 599. This is a count, not a
  storage bill. Of 424 READY app previews, 303 were unaliased and not marked as rollback
  candidates; all were less than 15 days old. No old-by-age READY candidate was established.
- Preserve the production alias and its designated rollback, the fixed unified Preview
  and its ready pre-cleanup baseline (commit `795c805`), previous verified rollback
  builds, all 18 route deployments, and all trust relationships, environment variables
  and valid domains. Router instances can use immutable hostnames without an alias.
- The 34 failed/canceled entries below have no app alias, no rollback flag and no
  current tracked path reference. They never became a successful build. These facts
  do not guarantee restoration of the original logs, settings or build artifacts.
- One same-branch SHA pair is an additional *investigate* case, not a deletion permission:
  older `dpl_7Ndc3yANrwVd25DKvYT8znbc1VXp` vs retained `dpl_EpzbstxyQBt6WBDD3DPZ3PNQT7pS`
  (commit `1a41ccb0e5c2288c2bfcd3c6c99d5f78d760d7aa`). Resolved deployment environment
  and access histories were not verified identical, so preserve both.
- [Vercel retention documentation](https://vercel.com/docs/deployment-retention) warns
  that unsuccessful deployments can be collected earlier and deletions eventually
  become permanent. Before any approved action, recheck aliases, project, production
  target, current use and rollback, and preserve necessary logs. No deletion on this report.

## Review-only: failed app Previews (17)

```text
dpl_CaVsxUV1HmKs3uVDErnw5rvq8mDo
dpl_F8MbA4CDCPst5WqqpdnjGQKXaFDt
dpl_54nsNQnoKnHGpwdfnVDgKk1dPRMg
dpl_8p5rkqHrmuHi55FF2x6rxyY9JDCS
dpl_JAtmHoPCyLeUVaffAjt6Fj3ut1Fv
dpl_2dzW6GAs62hKaYK4WXjov1R7QxWn
dpl_vJrhxJRywrXQrJfDBXvvXUq6oza3
dpl_F7FmTiXFJmLb5ni3W1MGrMskbGhF
dpl_EUVE9vDGCzyWbBXeFM5cUUBcHaDK
dpl_58kWLjaTkJy5vHt1KkqXKJo41HuU
dpl_H2QNi3zBzuocY1PJRs3wW11fMg4R
dpl_ALQuVdMs3nHupFVTcDEjKpTVZWzy
dpl_AwcVw75xuAwdCQVJ7gKB6RnRg9hL
dpl_66CGJyjKLa9s9QrieBk3QadTFLcy
dpl_6RkM4E812L2L4UsHYiVEnQ1uSoW6
dpl_7ZXnfsHEERdRQV4y42eHKmpbGKxL
dpl_6L8vQhsijEUZG7DWgvZLjhAaofAq
```

## Review-only: canceled app Previews (17)

```text
dpl_Hr54FjpXdQB6Vqizb8fuzuSuNR5W
dpl_5h4G3x3Ti9ZfgUZEiBWXUc5oFkkR
dpl_6w4wSPPPVXRkvTL21auiAaBUSRVF
dpl_5YeyF82Bbyq9pw6iRXkE7eCH3YKM
dpl_4jHjHkmNTRbbZLCehjpwavrpE7NS
dpl_5tJq4HtdnFo5WQ6CaFwgmpisjxEg
dpl_AnQZbTXzHwMmcU9oK9VjDRSXEFin
dpl_65DFzAee7SEm5Jf29PPrZJKCxrNs
dpl_DmfJ3mJ8CGWfkhaXNDGU3EmLGWi1
dpl_AmJE9gmfSxb8DHv67hkrSrTEcmGe
dpl_BkgVgq1zT89PF6oGevkopY3qogbB
dpl_FBSWS4P1s3GrU55ruwYz7gTFnNuP
dpl_79BQV2QPkva1rAfS8V3CvN1k8egg
dpl_Rw1o7t8nSXaHixnSMxK5adBSUxsM
dpl_F6AJxEJnMp7ZLnRKdPQmNSfy4MQw
dpl_25TDFGxzHMxR94uFuRh3ZXSWwG3Q
dpl_9HLKCj19LfQ47Si5vXzrbu98Whzp
```

## Approved cleanup: pre-deletion evidence (2026-12-20 15:23 AEDT)

The owner authorized only the 34 exact failures/cancellations listed above. Fresh team/project inventory, current alias listing and per-deployment alias checks matched all 34: failed or canceled app Preview, no active alias, no rollback marker, no tracked ID or deployment hostname dependencies outside this review at `6bd5539`. The production and stable Preview IDs and all independent router deployments are excluded.

Build-event tails were checked before removal, up to 25 per entry. The first error showed an adjacent-JSX syntax error in the CityClockPreferences component. For other errors the bounded evidence does not establish a root cause; no memory, disk or quota issue was identified in the sampled tails. For the cancellations the metadata confirms status; one retained six events and the others had empty tails. No raw logs or environment values are retained here. Original Git revisions (in order of the two lists):

- ERROR: `fbe1fad84ebe c270748d0e2d 2bb2c62e09a4 f1ffb27966aa a39b0461fefb 9a22527698b8 662e3a1c17b6 361329a218e0 7f7549f12e35 f9d455368561 8a30d94acf1a 1d452309b946 9ea7ae48b14a 515b62cf7fc5 3e9889402c94 3078bd27baa8 c11089327a47`.
- CANCELED: `989c69d30c20 25a9754452d9 926d547fe95e 8f3e7f8b4043 4a3a06d58b01 f41882f3cff3 792eb49aa8ea b692180eb10f a3384cbc0549 78db9aacd44e 500a469f8dee 46143992408c a726df062149 b7b47e91e46f 325329772dc3 78b838b8e21a f0ebe1a3baf4`.

### Ongoing retention rule

Five later successes brought the ready, unaliased/non-rollback inventory to 308: 115 unified-branch, 193 other Git branches; 203 less than 7 days old and 105 aged 7–14 days. 26 matched tracked evidence by deployment ID, hostname or commit. No READY deployment is authorized for removal in this pass. Keep permanent production/Preview entry points, known-good rollback checkpoints, open work and linked audit evidence, and all independent router endpoints even when unaliased. Reassess disposable READY app-only previews after 30 days, keeping the latest green build per active branch and at least two verified unified rollback builds; verify direct usage/references before proposing exact IDs separately. Do not apply broad automated deletion policy to this project or routing services.
