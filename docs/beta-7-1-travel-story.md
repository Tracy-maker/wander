# Beta 7.1 travel-story acceptance record

Scope: visual storytelling only on the existing Homepage and Quick Start. Keep the original navigation, My Trip example, interactive island trail and What If scenario buttons. No Main changes, API calls, new dependencies or alteration of the existing illustrations.

- Homepage: Discover, Plan and Adapt chapters in order, each with a working existing route link.
- Quick Start: Weather, Explore, Agenda, My Trip and Currency chapters in order, with the original island map and tool-guide interactions retained.
- Existing WebP artwork reused in full; added images lazy-load.
- Chapter navigation uses ordinary anchors; normal scrolling and reduced-motion preferences are respected. Content remains visible without IntersectionObserver.
- Acceptance targets: exact new Preview SHA, desktop and small-screen layout, no forced scrolling, original scene controls usable, all new links valid, images load, no horizontal overflow.

This record describes the intended acceptance scope and does not assert a CI pass or live deployment before results are checked.

## Local preflight after stylesheet consolidation

- No budget thresholds changed. Removed only obsolete selector branches with no runtime references (98 branches); checked runtime source and dynamic class prefixes. Existing test assertions that old grids/placeholder images are absent remain unchanged. Other branches of grouped selectors were retained.
- Vite production build: success. Existing client budget script: main entry 236/280 KiB gzip; styles 60,425/61,440 bytes gzip (1,015 bytes headroom); Home illustration 275/350 KiB. TypeScript typecheck and diff whitespace check passed.
- Previous candidate 5f887bc passed 702/702 unit/server tests and Firestore rules. Final commit's CI and hosted device checks are separate acceptance results.
