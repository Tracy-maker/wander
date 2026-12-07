# WanderWhiz — Travel companion

A guest-first travel web application for destination discovery, weather, world clocks, events and personal trip planning. React 18, React Router, Leaflet, Open-Meteo, Node.js and Vercel functions.

## System architecture

```mermaid
flowchart TD
 U[Traveller] --> R[React router and shared layout]
 R --> W[Weather and world clocks]
 R --> D[Food and Things to do]
 R --> E[Events]
 R --> T[My Trip]
 R --> P[Pip travel buddy]
 W --> M[Open-Meteo forecast and geocoding]
 D --> A[Same-origin discovery API]
 E --> B[Same-origin events API]
 A --> S[Provider adapters and cached results]
 B --> S
 T --> L[Local trip state]
 P --> Q[Optional bounded agent API]
 Q --> M
 S --> X[External place and event sources]
```

[Open the existing live demo](https://wander-liard.vercel.app/)

![WanderWhiz application icon](public/logo192.png)

## Application routes and responsibilities

| Route | Purpose | Main source |
|---|---|---|
| `/` | Home and navigation | `Home.jsx` |
| `/weather` | Forecast and packing advice | `Weather.jsx` |
| `/maps` | Food discovery | `Maps.jsx`, restaurant mode |
| `/attractions` | Things to do | `Maps.jsx`, attraction mode |
| `/time` | Local and saved city clocks | `TimeDisplay.jsx` |
| `/events` | Dated event discovery | `Events.jsx` |
| `/trip` | Saved places, plans and expenses | `TripPlanner.jsx` |

Page files live in `src/app/pages/`. Legacy account source is retained, but public account routes redirect to Events.

## Discovery, weather and trip logic

```mermaid
flowchart LR
 A[Select city and radius] --> B[Fetch matching places]
 B --> C[Normalize and deduplicate]
 C --> D[Apply category and rating filters]
 D --> E[Rank matching results]
 E --> F{Usable real photo?}
 F -->|Yes| G[Show photo and credit]
 F -->|No| H[Labelled illustration]
 G --> I[Save to trip]
 H --> I
```

Use actual provider coordinates and ratings; unknown scores must not be invented. Straight-line distance is not travel time. Place images must identify the actual place and preserve applicable attribution. The fallback illustration is not a real photograph. Weather advice derives from forecast values, not invented conditions. The expanded temperature/UV advice is pending [PR #32](https://github.com/Tracy-maker/wander/pull/32), not yet part of this documented main version. Saved cities use IANA time zones; daylight mapping is approximate. Expenses retain their currency data; do not assume a pending expense-policy change is released. Events are source-dependent and coverage is incomplete.

## Source responsibilities

| Layer | Paths and responsibility |
|---|---|
| Entry and shared state | `src/index.js`, `src/App.js`, `TripContext.jsx`: routes, layout and trip state |
| Presentation | `src/app/components/`, `src/wander.css`, `src/pip.css`: reusable cards, maps, forecasts, calendars and mascot |
| Place logic | `src/utils/discovery.mjs`, `mapData.mjs`, `mapProviders.mjs`, `attractionGuide.mjs`: filters, normalization, providers and attraction matching |
| Forecast and time | `travelWeather.mjs`, `weatherData.mjs`, `worldTime.mjs`, `cityPreferences.mjs`: forecast, advice, clocks and preferences |
| Trip logic | `tripPlan.mjs`, `tripCurrency.mjs`: favorites, day plans and currency-aware budget logic |
| Artwork | `eventArt.mjs`, `placeIllustration.mjs`, `EventArtwork.jsx`: category-based illustrations |
| Pip | `TravelBuddy/`, `pipGreetings.mjs`, `pipPosition.mjs`: greetings, position, optional agent interface |
| HTTP boundary | `api/*.mjs`, `server/index.mjs`: Vercel entry points and local server |
| Server services | `server/discovery.mjs`, `cityGuide.mjs`, `attractionDetails.mjs`, `tripLocation.mjs`: bounded external-data requests and normalization |
| Optional AI | `server/agent-http.mjs`, `travel-agent.mjs`: validated read-only travel tool calls and error handling |
| Verification | `tests/`, `.github/workflows/verification.yml`: unit, server and browser regression |

## Local setup and release checks

Use Node.js 22. From the root:

```bash
npm ci
npm run test:unit
npm start
# In a second terminal, for local API services:
npm run start:server
# Production frontend build:
npm run build
```

See [browser test instructions](tests/README.md), [acceptance criteria](tests/TEST-PLAN.md) and [release supervision](docs/RELEASE_SUPERVISION.md). For Vercel, `vercel.json` routes non-API URLs to the SPA and configures serverless functions. For local optional services, review the example environment files; keep actual credentials server-side. AI is optional and provider availability and limits must be handled gracefully. Never expose keys in client variables. External-source terms and licenses apply. Verify real provider connectivity separately from mocked regression tests.

## Release notes and known limits

Food photo fallback was merged in PR #31; the live deployment of that change has not been verified. Other open pull requests (including weather and provider changes) are not production features until merged and deployed. Vercel recently reported its free deployment quota limit. The repository includes legacy history and generated/cache files; these are excluded from the active index. Historical environment-file paths were detected; review them privately, remove any exposed secrets and rotate affected credentials. No secret contents were read for this documentation.

## Repository file index

Generated from the tracked active tree on `main`. Archived editor history, generated output, caches and potential credential files are excluded. A listed file is not necessarily an active feature.

<details>
<summary>Expand active file list (151 files)</summary>

- [`.env.example`](.env.example)
- [`.env.server.example`](.env.server.example)
- [`.firebaserc`](.firebaserc)
- [`.github/workflows/verification.yml`](.github/workflows/verification.yml)
- [`.gitignore`](.gitignore)
- [`README.md`](README.md)
- [`api/city-guide.mjs`](api/city-guide.mjs)
- [`api/discover.mjs`](api/discover.mjs)
- [`api/events.mjs`](api/events.mjs)
- [`api/travel-agent.mjs`](api/travel-agent.mjs)
- [`api/trip-location.mjs`](api/trip-location.mjs)
- [`docs/RELEASE_SUPERVISION.md`](docs/RELEASE_SUPERVISION.md)
- [`firebase.json`](firebase.json)
- [`package-lock.json`](package-lock.json)
- [`package.json`](package.json)
- [`public/favicon.ico`](public/favicon.ico)
- [`public/index.html`](public/index.html)
- [`public/logo192.png`](public/logo192.png)
- [`public/logo512.png`](public/logo512.png)
- [`public/manifest.json`](public/manifest.json)
- [`public/robots.txt`](public/robots.txt)
- [`server/agent-http.mjs`](server/agent-http.mjs)
- [`server/attractionDetails.mjs`](server/attractionDetails.mjs)
- [`server/cityGuide.mjs`](server/cityGuide.mjs)
- [`server/curatedCityGuide.mjs`](server/curatedCityGuide.mjs)
- [`server/discovery.mjs`](server/discovery.mjs)
- [`server/index.mjs`](server/index.mjs)
- [`server/travel-agent.mjs`](server/travel-agent.mjs)
- [`server/tripLocation.mjs`](server/tripLocation.mjs)
- [`server/voyageAttractions.mjs`](server/voyageAttractions.mjs)
- [`src/App.js`](src/App.js)
- [`src/app/components/CityAttractionGuide.jsx`](src/app/components/CityAttractionGuide.jsx)
- [`src/app/components/CityClockPreferences/CityClockPreferences.jsx`](src/app/components/CityClockPreferences/CityClockPreferences.jsx)
- [`src/app/components/CoffeeSupport.jsx`](src/app/components/CoffeeSupport.jsx)
- [`src/app/components/Current/Current.jsx`](src/app/components/Current/Current.jsx)
- [`src/app/components/Current/components/Metas/Metas.jsx`](src/app/components/Current/components/Metas/Metas.jsx)
- [`src/app/components/Current/components/Metas/components/Meta/Meta.jsx`](src/app/components/Current/components/Metas/components/Meta/Meta.jsx)
- [`src/app/components/Current/components/Metas/components/Meta/index.jsx`](src/app/components/Current/components/Metas/components/Meta/index.jsx)
- [`src/app/components/Current/components/Metas/index.jsx`](src/app/components/Current/components/Metas/index.jsx)
- [`src/app/components/Current/components/SubText/SubText.jsx`](src/app/components/Current/components/SubText/SubText.jsx)
- [`src/app/components/Current/components/SubText/index.jsx`](src/app/components/Current/components/SubText/index.jsx)
- [`src/app/components/Current/index.jsx`](src/app/components/Current/index.jsx)
- [`src/app/components/ErrorPopup/ErrorPopup.jsx`](src/app/components/ErrorPopup/ErrorPopup.jsx)
- [`src/app/components/EventArtwork.jsx`](src/app/components/EventArtwork.jsx)
- [`src/app/components/Filters/Filters.jsx`](src/app/components/Filters/Filters.jsx)
- [`src/app/components/Footer/Footer.jsx`](src/app/components/Footer/Footer.jsx)
- [`src/app/components/Forecast/Forecast.jsx`](src/app/components/Forecast/Forecast.jsx)
- [`src/app/components/Forecast/components/Day/Day.jsx`](src/app/components/Forecast/components/Day/Day.jsx)
- [`src/app/components/Forecast/components/Day/index.jsx`](src/app/components/Forecast/components/Day/index.jsx)
- [`src/app/components/Forecast/index.jsx`](src/app/components/Forecast/index.jsx)
- [`src/app/components/Header/Header.jsx`](src/app/components/Header/Header.jsx)
- [`src/app/components/List/List.jsx`](src/app/components/List/List.jsx)
- [`src/app/components/Loading/Loading.jsx`](src/app/components/Loading/Loading.jsx)
- [`src/app/components/Loading/index.jsx`](src/app/components/Loading/index.jsx)
- [`src/app/components/LocalTimeRing/LocalTimeRing.jsx`](src/app/components/LocalTimeRing/LocalTimeRing.jsx)
- [`src/app/components/LocationSearch/LocationSearch.jsx`](src/app/components/LocationSearch/LocationSearch.jsx)
- [`src/app/components/LocationSearch/index.jsx`](src/app/components/LocationSearch/index.jsx)
- [`src/app/components/Map/Map.jsx`](src/app/components/Map/Map.jsx)
- [`src/app/components/Navbar/Navbar.jsx`](src/app/components/Navbar/Navbar.jsx)
- [`src/app/components/Navbar/index.jsx`](src/app/components/Navbar/index.jsx)
- [`src/app/components/PlaceDetails/PlaceDetails.jsx`](src/app/components/PlaceDetails/PlaceDetails.jsx)
- [`src/app/components/PlaceIllustration.jsx`](src/app/components/PlaceIllustration.jsx)
- [`src/app/components/SpendingCalendar.jsx`](src/app/components/SpendingCalendar.jsx)
- [`src/app/components/Temperature/Temperature.jsx`](src/app/components/Temperature/Temperature.jsx)
- [`src/app/components/Temperature/index.jsx`](src/app/components/Temperature/index.jsx)
- [`src/app/components/TimeRing/TimeRing.jsx`](src/app/components/TimeRing/TimeRing.jsx)
- [`src/app/components/TravelBuddy/Pip.jsx`](src/app/components/TravelBuddy/Pip.jsx)
- [`src/app/components/TravelBuddy/PipGreetings.jsx`](src/app/components/TravelBuddy/PipGreetings.jsx)
- [`src/app/components/TravelBuddy/PipMascot.jsx`](src/app/components/TravelBuddy/PipMascot.jsx)
- [`src/app/components/TravelBuddy/TravelBuddy.jsx`](src/app/components/TravelBuddy/TravelBuddy.jsx)
- [`src/app/components/TripContext.jsx`](src/app/components/TripContext.jsx)
- [`src/app/components/UpdateProfile/UpdateProfile.jsx`](src/app/components/UpdateProfile/UpdateProfile.jsx)
- [`src/app/components/UpdateProfile/index.jsx`](src/app/components/UpdateProfile/index.jsx)
- [`src/app/components/WeatherImage/WeatherImage.jsx`](src/app/components/WeatherImage/WeatherImage.jsx)
- [`src/app/components/WeatherImage/index.jsx`](src/app/components/WeatherImage/index.jsx)
- [`src/app/pages/Auth/AccountForm.jsx`](src/app/pages/Auth/AccountForm.jsx)
- [`src/app/pages/Auth/AuthLayout.jsx`](src/app/pages/Auth/AuthLayout.jsx)
- [`src/app/pages/Auth/PrivateRoute.jsx`](src/app/pages/Auth/PrivateRoute.jsx)
- [`src/app/pages/Auth/forms/ForgetPassword.jsx`](src/app/pages/Auth/forms/ForgetPassword.jsx)
- [`src/app/pages/Auth/forms/Login.jsx`](src/app/pages/Auth/forms/Login.jsx)
- [`src/app/pages/Auth/forms/SignUp.jsx`](src/app/pages/Auth/forms/SignUp.jsx)
- [`src/app/pages/Events.jsx`](src/app/pages/Events.jsx)
- [`src/app/pages/Home.jsx`](src/app/pages/Home.jsx)
- [`src/app/pages/LoadingPage.jsx`](src/app/pages/LoadingPage.jsx)
- [`src/app/pages/Maps.jsx`](src/app/pages/Maps.jsx)
- [`src/app/pages/Profile.jsx`](src/app/pages/Profile.jsx)
- [`src/app/pages/TimeDisplay.jsx`](src/app/pages/TimeDisplay.jsx)
- [`src/app/pages/TripPlanner.jsx`](src/app/pages/TripPlanner.jsx)
- [`src/app/pages/Weather.jsx`](src/app/pages/Weather.jsx)
- [`src/assets/Home.jpg`](src/assets/Home.jpg)
- [`src/assets/Resources.jpg`](src/assets/Resources.jpg)
- [`src/assets/background1.jpg`](src/assets/background1.jpg)
- [`src/assets/background2.jpg`](src/assets/background2.jpg)
- [`src/assets/world-land.svg`](src/assets/world-land.svg)
- [`src/config.jsx`](src/config.jsx)
- [`src/contexts/AuthContext.jsx`](src/contexts/AuthContext.jsx)
- [`src/firebase.js`](src/firebase.js)
- [`src/index.css`](src/index.css)
- [`src/index.js`](src/index.js)
- [`src/pip.css`](src/pip.css)
- [`src/utils/attractionGuide.mjs`](src/utils/attractionGuide.mjs)
- [`src/utils/cityPreferences.mjs`](src/utils/cityPreferences.mjs)
- [`src/utils/curatedCityGuide.mjs`](src/utils/curatedCityGuide.mjs)
- [`src/utils/discovery.mjs`](src/utils/discovery.mjs)
- [`src/utils/eventArt.mjs`](src/utils/eventArt.mjs)
- [`src/utils/eventCities.mjs`](src/utils/eventCities.mjs)
- [`src/utils/getDailyForecast/getDailyForecast.jsx`](src/utils/getDailyForecast/getDailyForecast.jsx)
- [`src/utils/getDailyForecast/index.jsx`](src/utils/getDailyForecast/index.jsx)
- [`src/utils/getLoadOptions/getLoadOptions.jsx`](src/utils/getLoadOptions/getLoadOptions.jsx)
- [`src/utils/getLoadOptions/index.jsx`](src/utils/getLoadOptions/index.jsx)
- [`src/utils/getPlacesData/getPlacesData.jsx`](src/utils/getPlacesData/getPlacesData.jsx)
- [`src/utils/getPlacesData/index.jsx`](src/utils/getPlacesData/index.jsx)
- [`src/utils/getWeather/getCurrentWeather.jsx`](src/utils/getWeather/getCurrentWeather.jsx)
- [`src/utils/getWeather/index.jsx`](src/utils/getWeather/index.jsx)
- [`src/utils/mapData.mjs`](src/utils/mapData.mjs)
- [`src/utils/mapProviders.mjs`](src/utils/mapProviders.mjs)
- [`src/utils/officialNearbyAttractions.mjs`](src/utils/officialNearbyAttractions.mjs)
- [`src/utils/pipGreetings.mjs`](src/utils/pipGreetings.mjs)
- [`src/utils/pipPosition.mjs`](src/utils/pipPosition.mjs)
- [`src/utils/placeIllustration.mjs`](src/utils/placeIllustration.mjs)
- [`src/utils/travelWeather.mjs`](src/utils/travelWeather.mjs)
- [`src/utils/tripCurrency.mjs`](src/utils/tripCurrency.mjs)
- [`src/utils/tripPlan.mjs`](src/utils/tripPlan.mjs)
- [`src/utils/weatherData.mjs`](src/utils/weatherData.mjs)
- [`src/utils/worldTime.mjs`](src/utils/worldTime.mjs)
- [`src/wander.css`](src/wander.css)
- [`tailwind.config.js`](tailwind.config.js)
- [`tests/LOCAL-TEST-RESULTS.md`](tests/LOCAL-TEST-RESULTS.md)
- [`tests/README.md`](tests/README.md)
- [`tests/TEST-PLAN.md`](tests/TEST-PLAN.md)
- [`tests/agent-http.test.mjs`](tests/agent-http.test.mjs)
- [`tests/agent.test.mjs`](tests/agent.test.mjs)
- [`tests/attraction-guide.test.mjs`](tests/attraction-guide.test.mjs)
- [`tests/browser/package.json`](tests/browser/package.json)
- [`tests/browser/travel.test.cjs`](tests/browser/travel.test.cjs)
- [`tests/city-guide.test.mjs`](tests/city-guide.test.mjs)
- [`tests/city-preferences.test.mjs`](tests/city-preferences.test.mjs)
- [`tests/discovery.test.mjs`](tests/discovery.test.mjs)
- [`tests/eventArt.test.mjs`](tests/eventArt.test.mjs)
- [`tests/map-data.test.mjs`](tests/map-data.test.mjs)
- [`tests/pipGreetings.test.mjs`](tests/pipGreetings.test.mjs)
- [`tests/pipPosition.test.mjs`](tests/pipPosition.test.mjs)
- [`tests/place-illustration.test.mjs`](tests/place-illustration.test.mjs)
- [`tests/providers.test.mjs`](tests/providers.test.mjs)
- [`tests/server.test.mjs`](tests/server.test.mjs)
- [`tests/supervisor-quality.test.mjs`](tests/supervisor-quality.test.mjs)
- [`tests/trip-plan.test.mjs`](tests/trip-plan.test.mjs)
- [`tests/weather.test.mjs`](tests/weather.test.mjs)
- [`tests/world-time.test.mjs`](tests/world-time.test.mjs)
- [`tests/worldClockGreeting.test.mjs`](tests/worldClockGreeting.test.mjs)
- [`vercel.json`](vercel.json)

</details>

## Pip discovery tool (proposed)

`server/travel-agent.mjs` adds `find_nearby_places`: a read-only tool for restaurant or attraction searches within 10 km of the selected destination. It reuses the existing discovery provider, limits model output to eight matching records and leaves unknown ratings unset. No bookings, trip writes or event searches are added. See `tests/agent.test.mjs` for mocked provider checks. Real model access still requires configured credentials.

```mermaid
flowchart LR
 A[Pip question] --> B[Model tool selection]
 B --> C[Validated nearby search]
 C --> D[Existing discovery providers]
 D --> E[Bounded real place records]
 E --> F[Grounded answer]
```
