# WanderWhiz design system

Use current shared brand tokens and components before inventing a new control. The reference is a friendly travel notebook: familiar green accents, readable typography, consistent icons and quiet supporting details. Keep Pip’s warm character, not an enterprise dashboard. Extend [inclusive design](INCLUSIVE_DESIGN.md) rather than duplicating CSS.

| Pattern | Standard |
|---|---|
| Page shell | Common content width/grid, aligned title and primary action, responsive gutters; use flexible heights and let long names wrap. |
| Type | Consider 24–28px page titles, 18–20px section titles, 14–16px reading text, 13–14px button text and 12–13px help; adapt existing hierarchy, honor zoom and never compensate for unclear layout by enlarging everything. |
| Controls | Consistent focus ring, icon size, equal-height aligned controls within a group, clear primary/secondary/destructive hierarchy; practical 44px touch targets and sufficient separation. Plain labels before jargon. |
| Explore | City → category → relevant filters → results + map. Aim 35–40%/60–65% wide list/map, safe independent scrolling, and stacked or explicit mobile views; no irrelevant cross-category filters. |
| My Plan | Calendar near date/actions; compact schedule and map ~40/60 on wide screens, with responsive 420–560px initial map guidance and full view. Do not collapse or resize the main map on route-panel toggle. Explain stops without usable coordinates and offer confirmation. |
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

On My Plan, put days, Previous/Next, Calendar and Add stop next to one another at the top of the itinerary. Do not duplicate the first stop label above the list. Keep the map and schedule independently useful as the available width changes; do not shrink the map to make room for an error or active transport query. Position contextual failures where they happen, keep unaffected content, support fullscreen/fit/reflow, and flag any unpinned stop. Keep the default launcher clear of important tap targets.
