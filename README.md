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
