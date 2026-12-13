# WanderWhiz 118: combined acceptance

Ship one production build from 118 once the combined scope below is verified. A
passing test against mock data does not count as a live provider or user result.
No preview promotion, account billing change, or production feature flag change
is part of these acceptance actions.

| Priority | What to verify | Evidence required |
| --- | --- | --- |
| P0 | Typography, spacing, contrast, control states and focus on mobile and desktop | Visual review and browser checks of Home, Trips, Spending, Events and Privacy, with matched controls and no horizontal overflow |
| P0 | Device location versus trip location, activity date, local forecast, trip return and expense currency | Desktop and mobile journey: keep Melbourne as the device city, view a Japan itinerary, switch day, check a missing forecast without reusing yesterday's, record JPY and switch the spending display to AUD without changing the original receipt or trips |
| P0 | Regression | Run focused cross-page browser suite, TypeScript and production build on the exact candidate |
| P1 | Pip context and AI/provider data quality | The active destination/date must not be overridden by an unrelated location; unavailable forecasts, unverified listings and provider errors must be explicit |
| P1 | Firebase consistency | Verify two independent local emulator sessions; record a separate pass or blocker for hosted cross-device authorization and real data sync before enabling it |
| P2 | User friction and performance | Document a reproducible baseline and a consenting first-time usability pilot. Keep usage counts off by default and device-only; real participant findings must not be inferred from fixtures |

## First-time usability pilot (not yet conducted)

Use a fake itinerary and tasks in [design-and-user-validation](design-and-user-validation.md).
Obtain consent before observing, use pseudonymous run IDs, and keep raw notes no
longer than 30 days. Report sample size and distinguish unassisted completion
from hinted or blocked attempts. Do not record names, trip details or chats.

| Run | Device/browser | Task | Outcome (unassisted / hinted / blocked) | Elapsed seconds | First wrong turn |
| --- | --- | --- | --- | --- | --- |
| P01 |  |  |  |  |  |

## Performance baseline

The original homepage hero JPEG is 4,086,539 bytes. The equivalent WebP
derivative is 281,410 bytes (93.1% smaller). The source JPEG stays in the
repository; production builds should only load the WebP on Home. This is an
asset-size measurement, not a claim about production load time or real users.

## Compatibility gate

The existing ledger used two decimal places for IDR in older runtimes. A recent
Chromium runtime used zero by default. 118 keeps the established ledger unit
when writing and displaying IDR, regardless of the browser. Do not mass-convert
old IDR rows: the v1 data does not record the originating browser scale, so
some rows may need owner confirmation against the original receipt. Verify the
upgrade on representative test backups before production.
