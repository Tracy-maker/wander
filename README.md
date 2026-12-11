# WanderWhiz

WanderWhiz is a travel-planning beta for independent travellers. Find something to do, save it, and keep a trip budget and spending record without rebuilding your plans across several apps.

[Open WanderWhiz](https://wander-liard.vercel.app/) · [Quick Start](https://wander-liard.vercel.app/help) · [My Trip](https://wander-liard.vercel.app/trip) · [Currency converter](https://wander-liard.vercel.app/currency)

## What you can do

| Task | How WanderWhiz helps |
| --- | --- |
| Explore a destination | Browse food, attractions and events; check the weather and compare local times. Allow location for nearby suggestions, or choose a city yourself. |
| Organise a trip | Save places and events, then create and edit a basic itinerary without AI. Planned budget and actual spending are tracked separately. |
| Keep the right currency | Use a detected local currency or choose one. Existing expenses keep their original currencies, and totals are not silently converted. |
| Compare travel money | Convert an amount between supported currencies. Search by country, currency name or code and check when the rate was updated. |
| Get started or ask for help | Follow the illustrated island trail or read the quick tool guide. Pip, the optional AI assistant, can help draft an itinerary when available. |

## Product decisions

- **The traveller chooses.** Check the weather where you are or where you're going. Pick the two currencies to compare independently of your location and trip budget.
- **AI is an option, not a requirement.** A traveller can create, edit and save a basic plan without Pip. Check an AI draft before choosing to save it.
- **Show data limits plainly.** A currency conversion is an estimate, not a quote or a transaction. Activity coverage depends on the destination and providers. Check event details with the organiser.

WanderWhiz grew out of the original travel project in this repository. It was designed and iterated through user flows, business rules and browser testing, with AI-assisted implementation. It is a portfolio project and public beta, not a booking or payment service.


### Where results come from

| Feature | Default when no destination is chosen | When the traveller chooses another destination |
| --- | --- | --- |
| Explore, Weather, Events | Use the device’s location only with permission. If no location is available, ask for a city; never silently load a sample city. | Use that selection even if a location request finishes later. |
| World Clock | Show the device’s local time zone without guessing a city. | Keep an explicitly chosen home city and saved favourites. |
| Currency | A permitted location can suggest the **to** currency. Start with no assumed **from** currency. | Both currencies are editable. Do not infer nationality or overwrite a manual choice. |
| My Trip and Pip | My Trip uses the destination supplied for the plan. For nearby requests, use an authorized location or ask for a city. | An explicitly requested destination takes priority. Visiting a destination in Explore does not change the user’s physical location, saved trips or unrelated pages. |

Provider coverage varies. For example, a Melbourne-specific event feed contributes only to searches in its covered area; it does not make Melbourne anyone’s default.

## Release status

The [live site](https://wander-liard.vercel.app/) is the source of truth for what is available to travellers. A GitHub merge or a preview does not mean the live site has switched versions. The location-first release is tracked in [PR #92](https://github.com/Tracy-maker/wander/pull/92). The Gemini evaluation described below is separate and does not change production.

## Data and privacy

- Saved places, itineraries and expenses stay in this browser by default. With optional email sign-in, a traveller can explicitly sync a selected itinerary. Other saved items, expenses and Pip chat are not part of trip sync.
- The currency page retrieves reference rates from [ExchangeRate-API](https://www.exchangerate-api.com/). It calculates the amount locally without sending the amount or selected pair to the rate provider. Banks and currency exchanges may offer a different rate or charge fees.
- Pip sends chat content and relevant context to its model provider when used. Avoid entering personal, payment or reservation details. Free provider availability varies; manual planning still works if Pip cannot reply.

## Architecture

**At a glance:** a React web app, a small set of Node.js API endpoints, and trip data saved in the browser. Vercel serves the app and runs the production API endpoints.

```mermaid
flowchart TD
    U["Traveller"] --> UI["React UI · React Router · Leaflet maps"]
    UI <-->|"Plans, favourites and expenses"| Local["Browser storage · localStorage"]
    UI -. "Optional selected-trip sync" .-> Sync["Firebase email sign-in and Firestore"]
    UI -->|"Forecast"| Weather["Open-Meteo"]
    UI -->|"Reference rates only"| FX["ExchangeRate-API"]
    UI -->|"Places, events and location lookup"| API["Node.js API · Vercel Functions in production"]
    UI -->|"Optional Pip request"| API
    API --> Data["Destination and location data providers"]
    API -->|"Pip only"| AI["OpenRouter"]
```

- **Frontend:** React Router handles navigation and Leaflet renders maps. With the user's permission, the browser can look up what's nearby. Forecasts and reference exchange rates are fetched by the browser. Time-zone display and currency calculations also run there.
- **Backend:** The Node.js API validates incoming requests and normalises data from external providers. For example, `/api/discover` and `/api/events` serve destination results, `/api/trip-location` helps determine the local currency, and `/api/travel-agent` contacts OpenRouter only when Pip is used. Local development uses `server/index.mjs`; Vercel serves the equivalent production handlers from `api/`.
- **Storage:** My Trip saves favourites, itineraries and expenses in the current browser by default. Firebase Authentication and Cloud Firestore support optional, selected-itinerary sync. Manual planning doesn't depend on Pip.

## Pip: choosing the right tool for each task

I evaluate models against the job the traveller needs done. General conversation and drafting a saveable itinerary have different success criteria. Facts that an existing travel API can verify do not need a model to supply them. This separates product requirements from a preference for any one provider.

| Task | Approach | Release status |
| --- | --- | --- |
| Weather, world time and reference exchange rates | Use the forecast source, time-zone rules and rate feed directly for facts. A model may explain verified results, but it should not invent them. | Standalone tools are live; task-based routing inside Pip is a design direction. |
| General travel conversation | Keep the existing OpenRouter integration on its approved free routes. | Live. |
| Itinerary drafting | Compare candidates on whether they produce a draft that validates and can be saved, without inventing transit, opening hours or prices. The traveller reviews the draft before saving. | Gemini 3.5 Flash-Lite passed protected fixtures. Cloudflare Workers AI is under evaluation. Neither is the public itinerary provider. |
| AI unavailable | Keep manual itinerary creation, editing and saving available. | Live. |

In the protected pilot, Gemini generated two fictional Tokyo itineraries, one in English and one in Chinese. Both passed the itinerary validator and were exercised through Pip's Save itinerary button, then reopened after refreshing. A separate fixture confirmed a real weather tool call. These are functional checks, not a reliability benchmark or evidence of improved completion rates. The proposed Cloudflare route would handle complete drafting requests and try OpenRouter once if it cannot return a valid draft; the manual option remains available. That route is not deployed.

The pilot uses no real traveller prompts. [Google's use restrictions](https://aistudio.google.com/docs/terms#use-restrictions) require paid services for API clients made available in the EEA, Switzerland or the UK. [Google's unpaid data terms](https://aistudio.google.com/docs/terms#data-use-unpaid) also restrict submitting personal or confidential information. The unpaid Gemini pilot is not a public worldwide fallback.

## Development

| Directory | Responsibility |
| --- | --- |
| `src/app/pages/` | Travel and trip-planning pages |
| `src/app/components/` | Shared UI, maps and assistant interface |
| `src/utils/` | Data, weather, time, currency and trip logic |
| `server/`, `api/` | API endpoints and external provider integrations |
| `tests/` | Unit, server and browser regression tests |

Use Node.js 22. Run these from the repository root:

```bash
npm ci
npm run start:server
```

Start React in a second terminal with `npm start`. To check a change, run `npm run test:unit` and `npm run build`. Browser regression runs in [GitHub Actions](https://github.com/Tracy-maker/wander/actions).

### Optional Pip configuration

For local development, put the following in `.env.server`. On Vercel, use server-side environment variables. Manual trip planning does not need any of these settings.

- `AGENT_ENABLED=true`
- `OPENROUTER_API_KEY`: your private OpenRouter key.
- `OPENROUTER_MODEL=nvidia/nemotron-3.5-lightning:free`

Production also requires `AGENT_PUBLIC_ENABLED=true`. Pip is configured for approved free routes only; the in-memory rate limit is not a shared global quota. Never put credentials in React environment variables or commit them to GitHub. See [SECURITY.md](SECURITY.md) for private security reporting.
