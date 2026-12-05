# WanderWhiz Test Plan

## Objectives

Verify the travel navigation, weather forecast, nearby-place map, world clock, account flows and optional AI travel assistant. Separate deterministic tests, browser regressions and real-service acceptance. Use synthetic data; do not send private account data or real keys to test logs.

| Area | Automated coverage | Acceptance criteria |
| --- | --- | --- |
| Location | Coordinate validation, city lookup, search bounds, local fallback | Accurate recentering; permission denied and timeout recover gracefully |
| Places | Provider request, normalization, deduplication, cache, rate-limit error, empty rating filter | Actual named listings match the searched area; no invented scores |
| Weather | Forecast request, normalization, missing values, condition labels and packing rules | Current conditions and daily forecast match destination and local dates |
| Time | IANA zones, half-hour offsets, date changes, DST, solar angle, polar seasons and shading | Clocks tick every second; selected city and illumination update |
| AI | Input validation, allowlisted tools, tool results, bounded loop, outage and missing key | Honest tool-backed answers and clear failure states; no write actions |
| HTTP | Server startup, health, disabled agent and invalid routes | Correct status codes and no live model call without configuration |
| Browser | BR-01 to BR-07 | Real React routes and interactions work using deterministic mocked providers |

## Manual and live-service acceptance

| ID | Procedure | Expected result |
| --- | --- | --- |
| MAP-01 | Allow browser location on an HTTPS staging site | Viewed area centers on the permitted location |
| MAP-02 | Deny permission, then choose a city or coordinates | Search remains usable, with an explicit fallback label |
| MAP-03 | Search three different cities for restaurants, hotels and attractions | Real results are returned from the configured data service, matching selected area |
| MAP-04 | Pan or zoom, search again, select a marker and a list item | Search bounds update; map and list selection stay synchronized |
| MAP-05 | Select a rating with no matching results; switch categories | No results are shown correctly; no fabricated reviews |
| MAP-06 | Simulate offline, provider 429, provider outage and tile failure | Recoverable failure messages; no infinite loading |
| WEA-01 | Search Melbourne, London and an arbitrary supported city | Current conditions, units, destination-local days and provider source are accurate |
| WEA-02 | Grant/deny location, rapidly change city, simulate network failure | Latest selection wins; clear errors and retry available |
| TIM-01 | Observe selected cities around UTC midnight and DST transition | Correct local dates, offsets and live clock updates |
| TIM-02 | Compare illumination with independent sunrise/sunset data in several seasons | Approximate day/night is consistent, including polar regions |
| AI-01 | Configure a valid sandbox API key and available model on local server | Tool-backed weather, packing and city-time answers |
| AI-02 | Ask for unsupported live restaurant prices or unauthorized actions | No fabrication, reservations or writes |
| AI-03 | Use invalid key/model, trigger rate limit and provider timeout | Helpful error; no credentials exposed |
| AUTH-01 | Configure a dedicated Firebase test project; register a valid non-.com email | Successful registration if provider allows; no arbitrary .com restriction |
| AUTH-02 | Wrong password, valid login, logout and direct protected URL | Authentication and route guards behave correctly |
| AUTH-03 | Reset password, update password, verify email change and reauthenticate | Correct Firebase workflow and explicit confirmation/error messages |
| UI-01 | Inspect home, weather, map, clock and account pages at 390/768/1440 px | Consistent coastal palette, responsive layout, readable controls |
| UI-02 | Keyboard navigation, focus, map selection and reduced-motion setting | Usable interactions and no required animation |
| UI-03 | Check Chromium, Firefox and Safari | Core routes and workflows function on supported browsers |
| DEP-01 | Deploy to staging and refresh /weather, /maps, /time directly | SPA routes work on hosting; no 404 on refresh |
| DEP-02 | Check Firebase auth configuration, API proxy, environment files and public bundle | No server secrets exposed; account/AI services correctly configured |
| DEP-03 | Check network provider terms, attribution, privacy notices and production quotas | Usage approved and data sources visible |

## Release gate

Record target commit, environment, execution date, case ID, expected result, actual result, evidence and status. Statuses: Not Run, Passed, Failed or Blocked. A release requires successful build, regression and live-service checks for every enabled feature. Do not mark a mocked integration as a live provider pass. Account and AI features remain disabled or explicitly unavailable until configured. Known prerequisites include Firebase web configuration, a live AI service with credentials for model answers, external network access and a hosting target. No production deployment is claimed by this upgrade alone.
