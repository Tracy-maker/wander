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
