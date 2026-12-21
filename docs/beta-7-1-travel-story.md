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

## Follow-up: cinematic Home, Quick Start unchanged

Replaces the earlier Home story cards only; Quick Start's original interactive trail and added five chapters are unchanged. The original Home cover is full-viewport, retreating continuously with ordinary scrolling. Plan your trip and the four illustrated full-width acts reveal their heading and description from left/right, with real existing navigation actions. There is no scroll hijacking; reduced-motion users receive static content. Existing hero links, My Trip feature ordering, four example steps and six tool links are retained.

Local evidence on this candidate: TypeScript, Vite production build and the unchanged client budget script passed (CSS 61,081/61,440 bytes; main entry 236/280 KiB; Home image 275/350 KiB). Real Chromium desktop at 1440×900 measured a 1400×795 hero, retreating to around 1314px wide after 300px scroll; narrative text transforms moved from -43.57/+43.57px to zero as the chapter entered. Mobile 390 and 320px measured 366 and 296px-wide covers respectively, with four one-column illustrated acts, all images decoded, and no horizontal overflow. Both mobile widths opened the existing Quick Start successfully with five chapters. Reduced-motion setting produced transform:none. These are local UI checks, not full CI or production claims.

## Follow-up: why WanderWhiz, a warmer welcome, and a single ending

Home now begins with an original AI-generated illustrative coastal travel photograph (not a named destination or a real travel photo), with a short camera-like pan and scroll-linked retreat. Replaces the old Home illustration only; previous image remains in Git history. Optimized WebP: 1672×941, 241,506 bytes, one original hero request. Existing girl/Pip illustrated scenes remain; Quick Start is unchanged.

From scattered ideas to one journey: visible Instagram, Facebook, TikTok, Reddit, Xiaohongshu / RED, Google Maps saved pins, travel blogs, screenshots and guidebooks are illustrative sources, not integrations. As the group enters view, labels gather and the existing decorative Pip artwork follows a short scroll-linked route toward “Saved places → Daily plan → One map.” The original My Trip example, four actual workflow steps, and functional links remain. The duplicate six colored tiles and three extra utility buttons were removed. All six travel tools remain accessible through the main desktop/mobile navigation. Start Exploring and Quick Start are the two final actions, not duplicate cover actions. Home temporarily hides only the automatic greeting bubble while the ending is in view so the bottom buttons stay usable; manual Ask Pip and the stored greeting preference are unchanged.

Local acceptance: existing TypeScript and Vite production build passed; unchanged client budget script passed (CSS 61,044/61,440 bytes gzip; main entry 237/280 KiB; hero image 236/350 KiB). 13 targeted existing Home, navigation, Quick Start, greeting, Explore, map scrolling and four-width tool tests passed, with no test deletions or skips. Desktop 1440×900 and mobile 390/320px verified actual scroll-driven cover retreat, source tags and Pip motion, decoded images, four chapters, ending links, no document horizontal overflow, mobile navigation and Quick Start. Reduced-motion users receive static content. The final small CSS-only adjustment reduces label scatter and Pip's initial path to avoid visible label overlap. These are local acceptance results; full CI and preview results are separately recorded by the deployment and its workflow runs.

## Photographic chapter continuity and stronger scroll motion

Home only: retain the approved cinematic cover and replace the four Home chapter illustrations with four cohesive original generated photographic scenes (a coastal village café, a terrace-map planning moment, a rain shelter, and an evening market). These are illustrative creations, not photographs of a claimed named destination. Existing hand-painted artwork remains unchanged for Quick Start. The new lazy-loaded 1600×900 WebP images total 1,052,818 bytes.

Native scroll now drives a conspicuous camera-like reveal: each scene expands out from an inset crop at up to 1.32× zoom with alternating lateral movement, the chapter numeral rises, and the heading and copy enter from opposite sides. Pip travels across its own dotted inspiration path rather than staying near the same spot. Reduced motion and keyboard navigation preserve fully readable static content. The automatic greeting cannot cover the inspiration sequence or final buttons; the Ask Pip control remains.

Local evidence: TypeScript, Vite production build, and unchanged performance budget pass (61,122/61,440 CSS gzip bytes; 237/280 KiB entry; unchanged 236/350 KiB hero). Actual Chromium at 1440, 390 and 320px loaded all four 1600px-wide images without horizontal overflow; sampled near-entry zoom 1.243× settles to 1.00×, lateral movement about ±95/25/20px, and Pip horizontal travel approximately 303/259/210px respectively. Added 390px and 1440px regression checks for scroll-linked movement, all chapter image decodes, and reduced motion. Local UI testing is not a claim of live-device or full CI acceptance.

### Uncluttered story chapter imagery

Removed the large 01–04 overlays and numeric prefixes from Home's four photographic story captions; the approved five photographs, cinematic transitions, chapter titles, navigation, final actions and Quick Start artwork remain unchanged.

## User Guide: photographic manual and retained interaction

The existing /help route is now named User Guide (including Home's final button, footer and page metadata). Home's approved cover, chapter photographs and all existing visual motion remain unchanged. The guide retains the How it works workflow, the interactive five-tool trail, direct Currency stop, eight detailed tool topics, local weather location lookup, example trip, and all six What If scenarios with keyboard focus restoration. The map is explicitly an illustrative teaching route, not actual navigation.

A single fictional East Asian woman appears throughout twelve original generated photographic assets, matching the cinematic coast imagery while retaining the established Pip mascot. These are illustrative creations, not real destinations or photographs of the site owner. Images are optimized WebP (3,239,464 bytes total). No dependencies, providers or paid features were added. Former large cartoon artwork remains in repository history; its prior files are not destructively removed. Five editorial chapters now use the existing native-scroll 1.32× scale/alternating lateral reveal with reduced-motion support and ordinary functional links; the guide cover uses the approved scroll retreat.

Local evidence: app and browser TypeScript checks, Vite production build, unchanged budget (60,967 / 61,440 CSS gzip bytes, main entry 237 / 280 KiB, Home cover 236 / 350 KiB) passed. Browser preflight at 1280, 390 and 320px loaded the guide cover, overview and five station photos, with no horizontal viewport overflow. Regression coverage retains the original focus, map animation, route-coordinate, tool access and What If checks, and adds five-photo chapter motion and reduced-motion tests. This does not claim hosted or full CI success.

Final targeted local Chromium: 33 unique checks passed across serial and pre-extracted browser runs (including all five station controls at four viewport widths, real animated traversal and gait, keyboard focus, six What If scenes and Pip face clearance, guide direct topics, currency route, Home labels/entry, five photographic chapter scroll and reduced motion, and lazy page recovery). An initial parallel test-runner executable extraction conflict was resolved before retesting; no test was skipped or lowered.
