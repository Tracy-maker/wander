# WanderWhiz

A travel companion that brings local weather, places to eat, things to do, events and trip planning together in one place.

[Explore the live app](https://wander-liard.vercel.app/)

## How it works

WanderWhiz is a React application with a shared navigation and trip-planning state. Weather and world clocks use Open-Meteo and local time-zone calculations. The discovery pages request nearby places and events through a small Node.js backend, which handles external providers and returns consistent data to the interface.

```mermaid
flowchart TD
    U[Traveller] --> UI[React interface]
    UI --> W[Weather and world clocks]
    UI --> D[Food, attractions and events]
    UI --> T[My Trip]
    UI --> P[Pip travel assistant]
    W --> O[Open-Meteo]
    D --> API[Node.js / Vercel API]
    P --> API
    API --> S[External data providers]
    T --> L[Local trip storage]
```

## Main features

- **Weather and world clocks:** destination forecasts, packing suggestions and local times.
- **Food and things to do:** nearby discovery, filters and place details. Real photos are preferred; illustrations are labelled as such.
- **Events and My Trip:** discover activities, save ideas and organise travel expenses.
- **Pip:** an optional AI assistant that can use weather, time and nearby-place tools when a model provider is configured.

The assistant uses the same discovery backend as the Food and Things to do pages, so its suggestions can be based on actual place records rather than invented listings.

## Project structure

| Folder | What it does |
| --- | --- |
| `src/app/pages/` | Travel pages and their interactions |
| `src/app/components/` | Shared UI, maps, calendars and Pip |
| `src/utils/` | Weather, place, time and trip-planning logic |
| `server/` and `api/` | Data providers, API handlers and assistant tools |
| `tests/` | Automated tests and browser regression checks |

**Built with:** React, React Router, Leaflet, Node.js and Vercel.

## Run locally

Use Node.js 22.

```bash
npm ci
npm start
```

Run `npm run start:server` in a second terminal for the local API. Use the example environment files for optional providers and keep credentials private.

Run `npm run test:unit` and `npm run build` to check the project. More test instructions are available in [tests/README.md](tests/README.md).

External data coverage varies by location, and live AI requires a configured model. The deployed version may differ from the latest source.
