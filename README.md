# WanderWhiz

WanderWhiz is a travel companion for discovering a destination, checking local conditions and organising a trip without switching between several apps.

[Explore WanderWhiz](https://wander-liard.vercel.app/)

## Architecture

The React interface brings together destination discovery, weather, world clocks and personal trip planning. A Node.js API layer coordinates external data providers, normalises their responses and supports the optional Pip travel assistant. Trip preferences and saved items remain in browser storage.

```mermaid
flowchart TD
    U[Traveller] --> UI[React interface]
    UI --> W[Weather and world clocks]
    UI --> D[Food, attractions and events]
    UI --> T[Trip planner]
    UI --> P[Pip assistant]
    W --> O[Open-Meteo and time-zone logic]
    D --> A[Node.js API]
    P --> A
    A --> S[External data and optional AI providers]
    T --> L[(Browser storage)]
```

## Main features

- Explore nearby restaurants, attractions and events with destination filters.
- View local forecasts, packing suggestions and world clocks.
- Save places, organise itineraries and track travel expenses.
- Ask Pip for travel assistance when a model provider is configured.

## Project structure

| Directory | Responsibility |
| --- | --- |
| `src/app/pages/` | Destination discovery and travel planning pages |
| `src/app/components/` | Reusable maps, calendars and assistant interface |
| `src/utils/` | Data transformation, weather, time and trip logic |
| `server/`, `api/` | Provider integrations and API endpoints |
| `tests/` | Unit, API and browser regression tests |

**Technology:** React, JavaScript, React Router, Leaflet, Node.js, REST APIs and Vercel.

## Getting started

Use Node.js 22.

```bash
npm ci
npm start
```

Start the local API in a second terminal with `npm run start:server`. Configure optional providers using the example environment files. Run `npm run test:unit` and `npm run build` to verify changes.

Data availability depends on external providers and location. Live AI features require provider configuration.

## Optional free travel assistant

Set server-side environment variables in Vercel Preview (or `.env.server` locally):

- `OPENROUTER_API_KEY`: your private OpenRouter key.
- `OPENROUTER_MODEL=openai/gpt-oss-20b:free`.
- `AGENT_ENABLED=true`.

Production remains disabled unless `AGENT_PUBLIC_ENABLED=true` is explicitly set. The adapter only accepts approved free routes, caps prompt, completion and request prices at zero, and falls back to OpenRouter's free router if the GPT-OSS endpoint is unavailable. The fallback can use a non-OpenAI model but never intentionally selects a paid route. If the free model is unavailable or quota is exhausted, use the offline travel tips. The in-memory rate limit is not a shared global quota. Never put the key in React environment variables or GitHub. User questions and selected destination labels are sent to the model provider; avoid personal information.
