# Inclusive design and visual acceptance

Design for everyone; make complexity feel simple. Give each view one primary job. Use plain labels, visible focus, a distinct primary action, and progressive disclosure. Prefer responsive Grid/Flexbox and reusable tokens; do not use oversized type or fixed equal-height cards as a substitute for hierarchy. Keep list alternatives to maps, preserve route provenance, and keep the viewport stable when opening tools. Separate workspaces must not be scroll anchors disguised as tabs.

## Service states
- **Loading:** use a concise polite status inside the result region. Keep the heading, search context and surrounding tools available.
- **Empty:** say what was searched and suggest a next step. Do not treat a provider failure as a genuine empty result.
- **Partial:** keep usable results, identify affected data, and label stale data. Do not imply estimates, times, or routes were verified.
- **Error:** state what failed and how to recover in its own region. Do not repeat local failures in page-wide alerts. Severe data-loss or security risks need prominent alerts.
- Announce status text separately from retry and fallback links. Keep controls keyboard reachable and avoid stealing focus on load.

## Review checklist
Review Home, Explore/Food/Things to Do, Agenda, Weather, Currency, World Clock, My Trip, Pip and Help/Privacy as first-time, keyboard-only, mobile and detailed-planning users. Capture actual browser views at 320/390/768/1024/1440/1920px and check 200% text scaling, long labels, visible focus, contrast, ordering, and the applicable normal/missing/error/partial states. Check no horizontal page scroll, clipped critical controls, hidden works-in-progress or unlabelled storage changes. Include a manual screen-reader and touch pass before making accessibility claims. WCAG 2.2 AA is a target, not a certification.

Stage changes: audit the current journeys; adopt shared local states; improve individual map/calendar and task surfaces; rerun protected capability regressions and review checked screenshots. Use isolated fixtures and distinguish live evidence. Do not replace Firebase, Pip, activities/holidays, real routes, spending, exchange rates or data workflows for visual convenience.

## Shared foundations

Use existing WanderWhiz colors, containers and type rather than a second palette. Use relative type sizes for scalable text, a readable line height, logical start alignment, and width based on content instead of forcing equal-height cards. Shared task-recovery components use one touch-size, spacing and corner token; migrate older controls when the task around them is changed and verified. The project prefers 44 CSS px touch targets where practical, including icon-only tools with accessible names. Use the [W3C WCAG 2.2 criteria](https://www.w3.org/TR/WCAG22/) to check contrast, reflow, resize text, visible focus, unobscured focus and target size. Automated tests and root-font resizing do not replace browser zoom, physical touch, or screen-reader evaluation.

## First-pass review (stable baseline 47a441d)

The audit visited twelve actual public pages/views at six widths (320, 390, 768, 1024, 1440 and 1920), plus unknown/fallback URLs. It used repeatable local fixtures with external network blocked. A separate 200% root-font probe exercised these viewport extremes; this is not native system text scaling. First-screen captures cover each primary task, with synthetic location denial/service errors. Do not interpret the results as real provider availability or an accessibility certification.

| Area | Issue and intervention | Remaining |
| --- | --- | --- |
| Explore, Food, Things to Do | Location recovery competed with discovery. Compact recovery retains the retry/manual paths. Discovery keeps place list and selection; map has larger mobile area, an Escape-close fullscreen and restored focus, and a contextual tile failure message. | Verify real map/provider behavior separately; manual zoom and focus pass on assistive technology. |
| Agenda and Weather | Partially available data must not look like a full outage. Shared local notices preserve holiday/event or current/daily data and use a clear retry when applicable. | Verify more live provider/date cases; localized terminology with new and older users. |
| Currency | Location availability and rate availability were separate but similar and could dominate the converter. Keep the two messages close to their own controls and compact, without inventing rates or losing manual recovery. | Check system text sizes and accessibility for long currencies in more locales. |
| Home, World Clock, Help, Privacy, Maintenance, Pip entry | Baseline screenshots and keyboard/section checks; no purpose-driven structural change in this round. | Full task walkthrough with touch and screen reader. Empty/maintenance views should keep one sensible next step, not add decorative content to fill space. |
| My Trip / My Plan / What If | Original stable mobile map defaults to List and sample heading dominates. Track separately in draft #153, with four independent views and larger map. This branch does not combine or publish either draft. | Actual simulated scenarios, isolated hosted provider verification, and coordinated cross-branch review before release. |

Always retain meaningful labels, keyboard recovery, available data and the previous route/data semantics. Preserve all existing tests; use the local Chromium reflow check, route/fullscreen fixtures, and targeted error/empty/partial interaction tests, then repeat across actual screens. Use real browser recordings in Desktop, Tablet and Mobile before approval; list untested combinations explicitly.
