# WanderWhiz

A responsive travel companion for weather, nearby places, world clocks and a small optional AI assistant. The redesign uses a coastal teal, warm cream and coral palette across the public pages and account flows.

## Local setup

Use Node.js 22 and the existing npm lockfile. The upgrade retains the original React 18, React Router, Leaflet, Firebase and Create React App dependencies.

```sh
npm ci
npm run test:unit
npm start
```

Open `http://localhost:3000`. Home, Weather, Explore and World Clock are available without an account. Profile and account updates remain protected by Firebase authentication. For optional Firebase sign-in, copy `.env.example` to `.env.local`, set the Firebase web app configuration and enable Email/Password in your Firebase project. Configure the authorized domains and test registration, reset email and account updates in a dedicated test project. No demo login bypass is included.

## Explore nearby places

The Explore page uses Leaflet with OpenStreetMap tiles, not Google Maps. It attempts browser geolocation and offers an explicit Current Location button, city search, or manual latitude/longitude. HTTPS or localhost is required for browser geolocation. Named restaurants load automatically for the default area, granted location or selected city; category changes also refresh listings. Panning still requires **Search this area** to avoid high-volume requests. If the provider fails, retry or open the external Google Maps search. No listings are fabricated. For restaurant searches around Melbourne only, if the live Overpass request fails or is empty, a bounded query to City of Melbourne’s public 2024 café and restaurant census provides historical records, labelled with source and year. They are not current opening-hours or business-status information; verify directly. Other cities and categories retain retry and external search options. Disable the census fallback with REACT_APP_MAP_MELBOURNE_FALLBACK=disabled.

The default place-data service is [Private.coffee Overpass](https://overpass.kumi.systems/), querying [OpenStreetMap](https://www.openstreetmap.org/copyright). It permits app use but is an external community service, so availability and completeness are not guaranteed. Use a dedicated approved provider for production traffic. Its terms and privacy policy are linked in the app. Map and place requests reveal the viewed area to the providers. You can configure `REACT_APP_MAP_OVERPASS_URL` or set it to `disabled`. Legacy Travel Advisor configuration is supported, but do not embed unrestricted or secret provider credentials in a public client build. For production, put credentialed requests behind a controlled backend. OpenStreetMap does not provide review scores; ratings are not invented. A rating filter can therefore return no results.

City search first uses a small built-in list, then Open-Meteo geocoding (or an explicitly configured legacy geocoder). The weather page uses the [Open-Meteo forecast API](https://open-meteo.com/en/docs) with destination-local dates, seven-day forecasts and labelled weather-aware packing tips. Review the provider's terms, including non-commercial free-use conditions, before commercial deployment. Location and weather requests are cancellable; network failures are displayed rather than replaced with fictional weather or listings.

## World clock

A personal clock board lets users set one home city and save up to six favorites on the current device (no account required). City search uses IANA zones from Open-Meteo geocoding for unfamiliar cities. Each saved city shows current forecast conditions, refreshed every 15 minutes while the page is open. Sixteen fixed major cities use IANA time zones and the browser's internationalization APIs. Clocks update every second; an approximate solar illumination layer updates each minute, distinguishing daylight, twilight and night according to geographic coordinates, not fixed local clock hours. The offline land outline uses public-domain Natural Earth 1:110m geometry. The solar calculation is approximate and not for navigation. No location permission or mapping service is required for this page.

## Pip, the travel buddy

Pip offers deterministic packing suggestions without any model credentials. The optional model-backed agent can use three read-only tools: `get_forecast`, `get_packing_tips`, and `get_city_time`. Tool results are passed back to the model. The browser sends only the question and selected destination, not account details. The server obtains the forecast separately from the fixed weather API endpoint.

To enable real AI locally, copy `.env.server.example` to `.env.server`, set `AGENT_ENABLED=true`, `ZHIPU_API_KEY` from the domestic BigModel platform (model fixed to `glm-4.7-flash`). Keep this file private. In a second terminal run:

```sh
npm run start:server
```

The development server proxies API requests to port 8787. Alternatively build the frontend and serve it together with the API:

```sh
npm run build
npm run start:server
```

Open `http://127.0.0.1:8787`. The server is loopback-only and AI is disabled by default. It limits input size, request frequency and tool calls. The agent requires a separate API account and working model access; a ChatGPT subscription does not supply API credentials. Before enabling public AI, deploy a secured server with authentication or abuse protection, quotas, monitoring, and a same-origin reverse proxy. Do not expose the OpenAI key via a `REACT_APP_` variable. A static Firebase Hosting deployment alone does not run the Node server. Configure a server deployment and an API rewrite before enabling the AI feature online.

## Verification

- `npm run test:unit`: Node tests for map data, providers, weather, solar/time-zone calculations, agent tools and the HTTP server.
- `npm run build`: production React build.
- Browser tests use real Chromium with mocked external providers and synthetic data. See [tests/README.md](tests/README.md) for commands and [tests/TEST-PLAN.md](tests/TEST-PLAN.md) for full acceptance criteria.
- GitHub Actions runs builds and mock-provider browser regression tests. Real provider connectivity and Firebase account acceptance remain separate checks.

All new filenames, source comments, UI copy and documentation are in English. Do not commit real environment files, credentials or production data. The Firebase hosting configuration includes a SPA rewrite for direct links. Existing legacy source and tracked history are not removed by this upgrade.

### Global discovery and events (guest-only)
The public application no longer includes authentication routes; old account URLs redirect to Events. The world-clock board displays only the saved home city and favorites. Food and Things to do are independent pages, with cuisine filtering and transparent ratings/review-count/distance ranking. Ratings are never invented. The same-origin server uses the already-configured Travel Advisor provider when available, OpenStreetMap Overpass and (for attractions) Wikipedia landmark articles. For low-volume global keyword searches the server also uses Photon, an OpenStreetMap geocoder, with bounded area, cache, and rate limits. Photon is not a comprehensive restaurant directory or ratings provider; name matches are incomplete. Disable this demo source via PHOTON_DISABLED=true for high-volume use or configure a dedicated licensed provider. No new paid account is created. Public providers can be unavailable; Melbourne historical census remains clearly labeled, and global external map search is offered. 
Events uses the public Ticket Fairy API and, in Japan, joino's documented read-only nearby-event feed. Optional TICKETMASTER_API_KEY can broaden coverage. The calendar uses one travel city, a geographically nearby city from the supported catalog (if available), and a user-selected third city, saved locally. Default location is derived from browser time zone or permitted location; no account is needed. The default period is the next 30 days (up to 90 days may be selected). Confirmed paid entries have a ticket icon; free and unknown admission are separate. Multi-day/uncertain schedules must be verified with the source. Coverage is incomplete, and empty results do not mean no events exist.

### Attraction guide
Things to do now prioritizes mapped free admission, with strict free/paid/unknown filters and straight-line distance filters. Nearby park and museum searches use Photon when available; exact OpenStreetMap object tags provide fee, address, opening hours and Wikidata links (low-volume cached lookup, not an editing API bulk search). Only explicit fee=no/yes are classified. Opening hours and admission may change. Photos use exact Wikidata P18 and Wikimedia Commons license/author metadata; missing photos display a clear link to the real place rather than a substitute image. Route links open Google Maps walking, transit or driving with the verified destination coordinates; current origin is selected by the external route planner. No route duration is invented.

### My trip
Save food, attractions and events in a local-only travel notebook. Plan dated stops, manually reorder or arrange by nearest straight-line distance, and open Google Maps routes where coordinates are available. Event dates are validated; exact schedule still requires organizer confirmation. Budget is manually entered in one currency, with integer minor units and no automatic FX conversion. Weather-aware attraction sorting uses the current destination forecast and known indoor/outdoor category, preserves free-first and explicit distance/rating order. No login or account is required. Browser storage is not synced or backed up.

### Place card illustrations
Real listing photographs always take priority. Missing or failed images use original local SVG cartoon illustrations selected by cuisine or attraction category. Every fallback is labeled Illustration and links to real place photos; no illustration represents the actual restaurant, menu or landmark. The artwork needs no external image service.

### Navigation and scroll behavior
Home features appear as one ordered row on desktop and as a horizontal swipe strip on mobile. Route transitions respect reduced motion, and new pages start at the top. Food and Things to do use a single document scroll, a sticky desktop map, and opt-in map dragging/touch zoom. Wheel scrolling is always reserved for the page. Map markers and zoom buttons remain usable in either mode.

### Rich illustrated discovery cards
When real photos are missing, richer original category illustrations show a generic food or travel scene, not an actual menu or depiction of the business. BBQ, Chinese feasts, hotpot, gardens, wildlife, galleries and viewpoints have distinct visuals, with stable variations. Both photographs and illustrations open an accessible place-details dialog with existing verified fields, save controls and route links. No new image provider or account is required.

### Optional coffee support
The homepage coffee card uses AUD only, with suggested amounts and a custom amount. No location lookup, currency detection, conversion or payment backend is needed. Configure merchant-approved AUD variable-amount hosted payment links using REACT_APP_SUPPORT_CARD_URL, REACT_APP_SUPPORT_PAYPAL_URL or REACT_APP_SUPPORT_URL. The gift amount is a suggestion; visitors confirm the final AUD amount and currency on the provider page. Only trusted HTTPS provider URLs are accepted. International payment availability and conversion fees depend on the provider. No payment is collected without configured links.

Pip's optional friendly greetings use the visitor's device-local time, rotate original short messages across six day periods, show briefly at most once per five minutes per open app, and offer internal travel links. No AI calls, geolocation, notifications or background service are involved. Visitors can turn greetings off in Pip settings.

Events now also uses Headliner's documented free public Melbourne JSON feed, with its credit/logo and event-specific links. It is limited to the Melbourne metro (within 30 km of the selected city); feeds are cached for five minutes and listings with missing coordinates or cancelled status are excluded. Provider-supplied HTTPS artwork is displayed with credit when present; original category-matched SVG illustrations replace missing or broken images. Google is clearly labeled as an external search, never treated as an events API. The Headliner provider states API keys are not yet required and invites app developers to request one for future access. Other cities still depend on existing sources and optional Ticketmaster credentials; coverage is not guaranteed.

### Optional AI endpoint on Vercel
The same-origin /api/travel-agent endpoint is disabled by default. A protected preview can use a server-side ZHIPU_API_KEY, AGENT_PROVIDER=glm, and AGENT_ENABLED=true. Pip only requests glm-4.7-flash, listed as free by BigModel at implementation time. Verify current pricing and rate limits before activation; no automatic paid fallback is allowed. Keep the account uncharged and do not enable automatic recharge. Do not commit credentials or expose them in REACT_APP variables. Public access additionally requires AGENT_PUBLIC_ENABLED=true and should remain off until durable rate limits and spending controls are in place. Local per-instance throttles are not a global quota. No model provider or paid API has been activated. The roaming Pip frontend and offline greetings work without an AI key.

### Free-only AI daily quota
Use AGENT_PROVIDER=glm-global with ZAI_API_KEY for the international Z.AI endpoint, or AGENT_PROVIDER=glm with ZHIPU_API_KEY for the domestic BigModel endpoint. Keep GLM_MODEL=glm-4.7-flash. Verify that the model is still free and the account has no payment method or prepaid balance before enabling. No paid fallback or provider web search is used.
Create a free Upstash Redis database without adding a payment method and set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN on the server. The quota must be available before any model call. Atomic daily limits are 10 questions per IP hash and 100 model calls globally, resetting at 00:00 UTC. A question may use several model calls. A provider 402/429 blocks the shared quota for the rest of the UTC day. If storage is missing or unavailable, AI stops; no bypass. Do not enable public access until real credentials, free-account status, and live preview tests are verified. Do not add payment methods; Upstash upgrades all free resources when a payment method is added. Vercel's own usage limits are independent.
