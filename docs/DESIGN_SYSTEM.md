# WanderWhiz design system

Use current shared brand tokens and components before inventing a new control. The reference is a friendly travel notebook: familiar green accents, readable typography, consistent icons and quiet supporting details. Keep Pip’s warm character, not an enterprise dashboard. Extend [inclusive design](INCLUSIVE_DESIGN.md) rather than duplicating CSS.

| Pattern | Standard |
|---|---|
| Page shell | Common content width/grid, aligned title and primary action, responsive gutters; use flexible heights and let long names wrap. |
| Type | Consider 24–28px page titles, 18–20px section titles, 14–16px reading text, 13–14px button text and 12–13px help; adapt existing hierarchy, honor zoom and never compensate for unclear layout by enlarging everything. |
| Controls | Consistent focus ring, icon size, equal-height aligned controls within a group, clear primary/secondary/destructive hierarchy; practical 44px touch targets and sufficient separation. Plain labels before jargon. |
| Explore | City → category → relevant filters → results + map. Aim 35–40%/60–65% wide list/map, safe independent scrolling, and stacked or explicit mobile views; no irrelevant cross-category filters. |
| My Itinerary / My Routes | Itinerary: compact centered daily timeline, date rail and direct Add stop. Routes: map-first working area, collapsible desktop stops and touch-friendly result detail. Keep the day context and explain stops without usable coordinates. |
| Map and date tools | Real route overlays with strong contrast and visible stop order, fit known points/route, use stable controls/fullscreen when feasible, usable path directions without relying on color only, no fictional path for failed coverage. |
| Feedback | Loading with stable geometry; empty versus unavailable versus offline versus partial; keep successful data visible; inline retry/link where safe. Privacy/security or potential data-loss warnings remain prominent. |
| Accessible interaction | WCAG 2.2 AA test target, not a certification. Visible focus, native roles/labels, usable tab order and keyboard/focus restore, screen-reader status, contrast, 200% zoom, touch and safe-area handling; avoid Pip covering key actions. |

Capture matched baseline/candidate browser evidence at 320, 390, 768, 1024, 1440 and 1920px as applicable, including empty, long-name, loading/failure and actual route states. Browser layout checking alone is not a complete assistive technology audit.

## Visual proportion across routes

Apply this audit to Home, Explore, Agenda, Weather, World Clock, Currency, and My Trip and its subpages, not just the named regression. Use existing shared roles for title, subhead, body, supporting labels, and numbers. Headline size/weight should follow content priority rather than route-specific overrides; lead with the action or result the traveler needs. Review actual columns and vertical rhythm, not equal-height cards that leave empty space. Keep large content (maps, calendars, charts) distinct from controls and don't turn every stat or footnote into a bordered card. Record isolated exceptions and why they improve the page. On narrow widths and zoom, prefer reflow to tiny text or hidden information.

### Currency

- Give Amount, From, To and Swap consistent control dimensions and visually aligned baselines. Use quiet typography, compact Quick picks with comfortable targets, intentional desktop column balance and predictable stacking as width shrinks.
- Give trend its own useful plotting area. Lead with the latest valid market/reference rate, signed change versus the previous valid comparable quote when available, and dated history. Use readable date and value axes, visible data provenance and source timestamp/date, accurate number precision, and prevent mid-number wrapping without hiding digits. Support keyboard and a non-visual reading path to the values. A missing previous quote has no calculated change.
- If today has no published quote, show the last valid applicable source quote and date in a compact note; distinguish expected publication gaps from a failed request. Never relabel a previous date as today. Do not interpolate invented points, silently backfill missing days, or bind a current-rate quote to a receipt's historical value. Days with no quote must remain absent; if the plot joins recorded observations visually, explicitly note that the line does not represent interpolated quotes.

## My Trip, global tokens and controls

For working tool pages use the shared 26–28px responsive title token at normal text size; a marketing hero or a named sample can have a documented display treatment. Use the shared section title (18–20px), card title (16px), body (14–16px), controls (14px), and notes (12–13px) roles instead of setting sizes by eye. Set tone using hierarchy and semantics, not weight on every label. Recheck at 200% text zoom.

The shared ActionButton defines primary, secondary, icon, tab and filter appearances with accessible names and about 44px interaction height at normal scale. Preserve native form submit/disabled behavior, use links for route navigation with the current state announced, and keep visible focus. Check equal control heights, alignment and wrapping inside a group, including with long labels and error states. Visual button consistency still needs per-surface evidence, not just existence of the primitive.

On Itinerary, put the date rail/calendar and Add stop at the top; keep the stop actions contextual and editing/reordering deliberate. Do not repeat the day title or add a separate daily budget sidebar. On Routes, keep the map useful as the available width changes; do not shrink it to make room for an error or active road query. Position contextual failures where they happen, keep unaffected content, support fullscreen/fit/reflow, and flag any unpinned stop. Keep the default launcher clear of important tap targets.

## Images and illustrations

Prioritize a correctly matched photo with permission to display it (provider terms or a stated reuse license, source and credit retained as required). Next use an approved, relevant original editorial illustration only where the page benefits from it. A well-spaced text-only state is the default when those checks cannot pass or a linked image fails. Do not put a generic landscape or crude geometric thumbnail into an actual place/event photo slot. Do not invent the location, creator, license, or image coverage. Do not repeat the same fallbacks across every listing.

A reviewed illustration library should distinguish eight editorial types: park/nature, museum/gallery, restaurant/café, lodging, coast/beach, city/landmark, market/festival and transit. Use the established warm travel-storybook palette, thoughtful composition and detailed subject cues. Pip and existing Quick Start original illustrations are intentional, not stock scenery. Store reusable approved assets ahead of time; no live generated imagery, subscription or paid request. In content that identifies a location, visibly label editorial art “Illustration” and keep its accessible description distinct from a photo of the place. Decorative flourishes stay decorative.

Use a shared crop/rounded geometry for comparable surfaces, reserve reasonable space only when an eligible image exists, and preserve the focal subject. Use the card's title/link even if imagery is blocked. Do not upscale poor assets or stretch aspect ratios. Use intrinsic dimensions and lazy decoding/loading below the fold as appropriate; keep loading and missing states from causing jumps. Legal source, image type and human quality review are required before adding an asset to the library.

## Runtime typography acceptance

Use DevTools or `getComputedStyle` on the rendered global My Trip areas and the five per-trip views, not just token names in a stylesheet. Record route, screen width, zoom, selector or accessible name, actual font size/weight/line-height, and expected design role. Fix cascade/selector collisions, including mobile and legacy overrides, rather than adding hard-coded sizes. Inspect title proportion and compare same-role section headings, card names, bodies, notes and action labels. Repeat for text zoom and long content, including any exception recorded in the audit.

Editorial review assets: [storybook category library](visual-assets/README.md).

## Flexible content and stable panels

Use shared grid, flexible panel, disclosure and scroll primitives where content actually has those needs. Put `min-width: 0` and, for constrained grid/flex children, `min-height: 0` at the correct boundary. Keep headings, toolbar actions and normal-length related details on one row where they fit; wrap in source order instead of clipping. Let standalone cards take their natural height. Equal-height panels pair related surfaces, not arbitrary cards. Keep body text and titles aligned to the reading edge; center controls, icons and short status indicators only where helpful. Map, calendar and chart readability takes priority over secondary help. Avoid layout shifts when data or images load, fail or are replaced.

On wide Agenda layouts the calendar's intrinsic content sets the shared bounds. The event panel aligns to the calendar's top and bottom and scrolls independently, with roughly three complete typical event cards at rest. Long or zoomed content may show fewer; never truncate names or hide controls to force a count. No event pagination; month/date navigation stays. Additional panels below do not move as event counts change. Nearby City uses named, independently expandable groups with summary visible and normally at most one open. Show about two complete typical recommendation cards before scrolling; use existing sourced items and clear missing-data states, never invent recommendations to fill capacity. Accordion or list changes below Agenda do not resize the calendar or event panels.

A scroll region must have a meaningful accessible name, keyboard-accessible entry and exit, visible focus, and discovery text or non-obscuring continuation affordance when content overflows. Mouse wheel, touchpad, touch and keyboard must still scroll if a scrollbar is visually hidden. Respect forced colors; an affordance alone cannot replace keyboard access. Preserve the browser's normal page scroll on phones and wherever narrow or enlarged text makes an inner viewport too small. Never trap focus, obscure functions under the sticky UI, or disable primitives such as pinch zoom. Fold auxiliary content where appropriate, not primary tasks. Use actual browser geometry and behavior to validate these rules.

### Daily Spending and other growing collections

Measure whether repeated records grow the surrounding page indefinitely. For Daily Spending, keep desktop log and calendar surfaces aligned, with the selected day's ledger reserving room for about three ordinary records and its own focusable, unpaginated scroll window. Keep stats and reports outside that viewport. Put edits inside the independent window (or an accessible dialog) and make every amount, label and action available at enlarged text. Group amount and payment currency, and category and expense type, where the form's available width permits. Use normal document flow below the desktop breakpoint or if enlarged text leaves the ledger too narrow. Prefer this shared mechanism only where testing shows it helps; do not force bounded scroll on critical tasks that read better as an ordinary or grouped list.

### Secondary navigation
Independent global My Trip areas and Daily Spending use established view-tab styling: quiet text links with a green underline, soft tint and stronger text for the active view. Keep primary workspace navigation visually distinct. Use 44 px minimum touch targets and allow the links to reflow on narrow screens; identify the active page programmatically and keep direct links working.


## WanderWhiz Beta 7 — Global Design Unification & Visual Polish

The current product is a travel companion, not a dashboard. This guide describes the shared presentation layer; it does **not** change route, account, itinerary, spending, provider, or synchronization rules.

## Shared layout and visual grammar

- Main navigation: the same fixed brand header and five primary destinations on every page. `--ww-header-height`, `--ww-shell-width` and `--ww-page-gutter` establish the common edge and page rhythm. The core shell is 1240px maximum, with responsive 20/12px gutters. Long-form legal/guide reading and task forms may use a narrower centered measure, with naturally left-aligned labels.
- Existing brand ink, teal, warm cream and coral are unchanged. Main actions use `ActionButton` / `.ww-control[data-variant=primary]`; secondary and dangerous controls retain their respective semantics. Primary action, secondary action, and navigation are distinct. Focus indicators remain visible.
- Tokens in `src/app/design/primitives.css` define headings (26–28px page and 18–20px section), 15px body, 13px note, 14px controls, 44px minimum target, spacing, control radius and panel radius. Existing successful editorial display typography in Home and Guide is a deliberate exception; large temperature/clock/converted-value numerals are data, not headings.
- `src/app/design/view-tabs.css` defines the shared navigation link treatment: one continuous region, a subtle current-view indicator and keyboard focus, not independently boxed primary buttons. Travel Essentials has three equal segments directly under the main header and a consistent position between all three tools. My Trip retains the first and second layer structure and responsive grouping; Day/Map and spending views use the same link treatment.
- Cards represent useful content or operations, not decorative nesting. Shared panels use the quiet border, radius, spacing and existing low shadow; data cards and immersive scenes use distinct surface treatments only when content requires it. Leave calendars and maps at stable sizes; do not convert their independent scrolling into page overflow.
- Mobile: do not shrink body or category text merely to fit a row. Wrap grouped controls into an even grid, retaining all targets. Desktop/tablet calendar and Add stop layout avoids a row of empty narrow columns. Use the same visible heading hierarchy for loading, 404, or error states; do not remove warnings or actions.

## Page identities

| Area | Preserved visual intent | Shared rules |
| --- | --- | --- |
| Home | Approved full-scale editorial photography, storytelling, Pip | Shared header, capped editorial axes, restrained movement without clipped text |
| User Guide | Existing illustrated tour, character, photos and text | Same visual grammar, visible touch targets and keyboard controls |
| Explore / Agenda | Exploratory map and calendar, locality and real data | Equal shell width, readable filter text, section hierarchy, stable results/map/calendar |
| Travel Essentials | Weather natural scenery, World Clock real satellite/time, Currency precision | Equal tabs/width/top, unchanged data, full-image scroll stays below the shared navigation |
| My Trip / Account | Practical workspace and readable form | Shared secondary navigation styling, compact responsive controls and explicit focus, no workflow changes |
| Privacy / recovery / errors | Calm, accessible, readable | Shared section hierarchy, narrower measure, clear acceptable actions |

Design comparisons must use the actual rendered application at multiple widths; an isolated fixture demonstrates layout but is not production service verification. Never change the existing free-service quota, credentials, user data, authenticity of media, or acceptance thresholds to obtain a visual pass.

## Final Beta 7 task-first maturity review (26 December 2026)

The approved direction is a mature intelligent travel planner and decision companion, not an ever-growing collection of utilities. The owner's 34-surface design review was accepted before implementation. On 27 December the owner explicitly rejected the new home presentation and requested restoration. Preserve the exact established cinematic Home layout, story copy, photography, scroll-linked motion (respect reduced motion), example itinerary and original final actions from 73fe1ba. No task-first Home redesign. Continue saved journeys without exposing private names or records. The separate Guide, privacy, security, account and fallback pages remain routes, not removed features.

My Trip retains its four top-level areas and separate Overview plus five per-trip working views (Itinerary, Routes, What If, Spending, Memories). The shared visual hierarchy uses the original ink, teal, coral, paper, 44px targets, native keyboard/ARIA, and proportional map/route space. The real globe and existing real map components, evidence, route actions and full map access remain intact. Default mobile Pip is placed in the header gap so it does not obscure route and form actions; deliberately dragged positions are retained. The current large map position is retained rather than shrinking it for a visual diagram. What If's six scenario controls remain reachable when switching; a comparison remains user-initiated and read-only until confirmed. Only use existing safe automatic calculation where input and evidence permit, preserve explicit choices for duration/stop/price, protect fixed stops and paid records, and preserve the current apply/undo/version gates. Explicitly distinguish missing or unchecked data. Do not issue provider calls solely for appearance, background comparison or testing. Do not add dependencies, services, API accounts, paid options, identity or quota changes.

Verification: actual rendered 320/390/768/1280/1440 (plus other existing responsive gates); all primary and secondary routes, new and saved journeys, Pip draft/approval, Itinerary and Routes, six scenarios, spending/ledger/memories, account recovery, route unavailable, provider quota, keyboard focus, zoom and reduced motion. Synthetic evidence is not live network, user-record, or physical-device evidence. Owner reviews one integrated preview before formal release, with full CI and rollback retained. After acceptance, freeze Beta 7 for long-term maintenance; only real defects, security, and provider compatibility/reliability within free limits.
