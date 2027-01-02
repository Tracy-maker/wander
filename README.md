# WanderWhiz

WanderWhiz is a travel-planning beta for independent travellers. It brings nearby discovery, daily itineraries, travel information and spending together. You can make and save a trip without using AI or creating an account.

[Live site](https://wander-liard.vercel.app/) · [Explore](https://wander-liard.vercel.app/attractions) · [My Trip](https://wander-liard.vercel.app/trip) · [User Guide](https://wander-liard.vercel.app/help)

The footer shows the public product series and its beta milestone (for example, **v0.1 · Beta 7**). [The release module](src/app/release.ts) keeps the exact product version used to derive that label. The private npm package has its own version, and old branch evidence in `docs/` describes historical candidates, not the live release.

[Where your trip data is kept and how to remove copies](docs/DATA_PRIVACY.md)

Current maintenance and release audit: [final Feature Freeze checklist](docs/FINAL-FEATURE-FREEZE.md), [single backlog](MASTER_TASK_LIST.md), [API lifecycle inventory](docs/API_LIFECYCLE_INVENTORY.md), [maintenance guide](docs/MAINTENANCE.md). Beta 7 is the product milestone. Any independently tested Preview remains separate from the live site until explicitly approved.

**Feature Freeze reference, 2 January 2027 AEDT:** this documentation was reviewed against stable Main `b7ea7ddd1d1f64784af3406e7aa1b80656d02ad7`. A checkout or Main commit is not proof of the live deployment; verify the exact current public alias and deployment separately. The 29 December guide-only release `041735b` and other dated evidence are historical records. See the [final maintenance checklist](docs/FINAL-FEATURE-FREEZE.md) and [release gate](docs/RELEASE-GOVERNANCE.md) for mandatory real-service checks. Existing live road/AI witnesses are sampled historical results, not comprehensive worldwide availability. Actual hosted account sync must not be inferred from preview or emulator results. As of the 30 December scope decision, public transport routing is retired; Walk and Drive are the supported modes. Feature Freeze: confirmed defects, protected business-flow and data-quality maintenance only. No paid model or new provider required.


## Product rules

- **The traveller chooses the destination.** If they choose a city, use that city. Otherwise, location-aware tools can use an authorised device location. If there is no location, offer manual search instead of assuming a city.
- **Plan first, sign in only to sync.** My Trip keeps favourites, itineraries, accommodation and expenses in the browser by default. Signing in does not upload existing data. Where enabled, users may explicitly copy individual trips, back up a device, or opt into the private travel workspace for individual trip, favourite, budget and expense records. The workspace pauses conflicting edits and deletions for review rather than silently choosing a winner. Pip chat and unrelated browser data are excluded. See the [data guide](docs/DATA_PRIVACY.md) for differences between these modes.
- **Keep budgets distinct from spending.** Planned budget and actual expenses serve different purposes. Existing expenses retain their recorded currency; the converter provides reference estimates, not exchange quotes.
- **Show only known locations.** An itinerary stop without verified coordinates stays in the list instead of receiving an invented map pin. A draft does not become a saved trip until the traveller confirms it.
- **Keep manual planning independent.** A slow or unavailable model must not block creating, editing or saving a trip. Listings and place coverage vary by source; confirm live details with the organiser or venue.

## Using My Trip

A saved trip has five working views: **Itinerary**, **Routes**, **What If**, **Spending**, and **Memories**, plus a separate **Overview** for trip dates, accommodation and settings. They share one saved trip and date context. In Itinerary, select a day, choose Add stop, or edit an existing stop. For incomplete times, use Set times or Let Pip suggest times. Suggestions are a reviewable draft: known hours and checked transfers are distinguished from daytime assumptions and planning buffers, and unplaced visits are retained for another time or day. In Routes, explicitly choose Walk or Drive and Show route; incomplete routes retain verified legs without inventing totals. What If offers Bad weather, Sleep more, Walk less, Spend less, Less time and Skip a stop. Compare the original and suggestion, review missing evidence, then choose Use this plan or Keep original; Undo is protected against later edits. Use Spending for real payments and separate planned estimates, and Memories for confirmed visits and notes.

## System architecture

These are the application's components. The [live site](https://wander-liard.vercel.app/) is the source of truth for which revision has rolled out; committing documentation does not deploy a release.

```mermaid
flowchart LR
    User["Traveller"] --> Web["React · TypeScript · React Router · Leaflet · optional Three.js globe"]
    Web <--> Local["Browser storage: itineraries, favourites, spending"]
    Web --> Device["Local time zone and currency calculations"]
    Web --> Weather["Open-Meteo forecast"]
    Web --> FX["Exchange-rate reference data"]
    Web --> Art["Firebase Hosting · public immutable artwork"]
    Web --> API["Node.js API · Vercel Functions"]
    API --> Places["Place, event and location providers"]
    API --> Pip["Pip conversation and travel tools"]
    Pip --> OR["OpenRouter · approved free models"]
    Web -. "Verified email and explicit backup / sync consent" .-> Sync["Firebase Authentication · Cloud Firestore"]
    API --> Route["Regional road engines · guarded Geoapify backup"]
    Pip -. "Optional gated free failover" .-> CF["Cloudflare Workers AI"]
```

| Boundary | Responsibility |
| --- | --- |
| Browser | Search and display travel information, render maps, keep guest plans, calculate time and currency, and let the traveller review a draft. |
| Vercel API | Validate requests and normalise provider data. `/api/discover` handles places; `/api/events` serves event listings; `/api/trip-location` looks up currency; `/api/travel-agent` handles Pip. Provider credentials stay on the server. `/api/route-estimate` handles real walking and driving estimates; a regional engine is preferred, and metered Geoapify admission is account-quota guarded. |
| External data | Supply factual answers or results. Weather comes from Open-Meteo, not from a model's memory. Rates are reference data; the entered amount is calculated locally. |
| User data | Store records locally unless the traveller explicitly chooses a supported backup or sync operation. Pip should not receive a traveller's saved expenses, payment details or booking references. |

## Travel Essentials and imagery

Weather, World Clock and Currency are grouped under Travel Essentials. The optional interactive 3D globe uses historical NASA textures (not a live satellite feed) and keeps an accessible 2D fallback. Approved decorative photos are served from versioned Firebase Hosting URLs; critical branding and interactive assets have same-origin fallbacks. See [asset maintenance](docs/FIREBASE_ARTWORK_WORKFLOW.md) and [credits](docs/FIREBASE_VISUAL_CREDITS.md). There is no requirement to create an account, enable live sync, or use AI for manual travel planning.

## Which tools and models fit Pip?

The point of multiple providers is to fit the task, not to rate one provider as universally better. A conversation needs clear, natural replies. Itinerary drafting needs an output the app can check and the traveller can choose to save. A fact already available through an API does not need to be generated by a model.

| Need | Design choice |
| --- | --- |
| Current weather, local time or exchange rates | Use a data API or device rules first. A model may explain a verified result but must not invent it. |
| General conversation and trip clarifications | Use OpenRouter, an inference gateway rather than a model itself. The current configuration routes through approved free models. |
| A complete day-by-day itinerary | Use a model suited to producing an editable draft. OpenRouter remains primary. The implementation contains a server-only Cloudflare Workers AI `gpt-oss-20b` fallback for eligible requests; it is disabled by default and must only be enabled in an approved, verified free environment. |
| The drafting route cannot produce a valid result | Eligible transient OpenRouter failures may use the single configured Cloudflare fallback; input, timing and free-provider guards apply. When neither route can return a valid draft, manual planning remains available. |
| Alternative drafting model | Gemini 3.5 Flash-Lite is a separate design candidate, not a public route. [Google's Gemini terms](https://aistudio.google.com/docs/terms) distinguish private unpaid use from serving an application in certain regions. |

**Gated drafting design (availability depends on the environment):**

```mermaid
flowchart TD
    Q["Traveller request"] --> K{"What does the traveller need?"}
    K --> |"A fact"| D["Data API or device rules"]
    K --> |"Chat or missing trip details"| O["OpenRouter conversation"]
    K --> |"Complete trip request"| O
    O --> V{"Usable response?"}
    V --> |"Yes"| R["Review and explicitly save a valid draft"]
    V --> |"Eligible transient failure"| C["One gated Cloudflare backup attempt"]
    V --> |"Unavailable or invalid"| M["Continue with manual planning"]
    C --> |"Valid draft"| R
    C --> |"Unavailable or invalid"| M
```

Draft validation checks the destination, days, budget, currency and required activity fields. A model proposes activities; unverified ticket prices, opening hours or travel details remain unknown. The same My Trip workflow handles confirmation and saving.

## Development

Use Node.js 22.18 or newer within Node.js 22 (or Node.js 24). The React application is built with Vite and the application and service code are written in TypeScript. The existing `api/*.mjs`, `server/index.mjs` and shared `.mjs` import paths are compatibility entry points. Vercel packages the TypeScript modules these entry points use.

```bash
npm ci
npm run typecheck
npm run start:server
```

Start React in another terminal with `npm start` (http://127.0.0.1:3000). Vite proxies local `/api` calls to the Node server on port 8787. `npm run build` creates the client in `build/`; `npm run build:api` bundles the Vercel API handlers separately.

Manual planning does not need model credentials. For the current Pip implementation, set `AGENT_ENABLED=true`, `OPENROUTER_API_KEY` and an approved `OPENROUTER_MODEL` in the server environment. Production access also requires `AGENT_PUBLIC_ENABLED=true`. Existing approved `REACT_APP_*` setting names still work. Only exact names on the browser allowlist are exposed; arbitrary `VITE_*` settings are not public. Never commit credentials or expose them through browser environment variables. See [SECURITY.md](SECURITY.md) for vulnerability reporting.

| Directory | Purpose |
| --- | --- |
| `src/app/pages/` | Travel tools and trip views |
| `src/app/components/` | Shared UI, map and Pip interactions |
| `src/utils/` | Travel data, location, itinerary and currency rules |
| `server/`, `api/` | Endpoint handlers and external service adapters |
| `tests/` | Unit, service and browser checks |

## Service limits and lifecycle

For this personal/non-commercial case study, keep the existing Vercel Hobby hosting and functions and Firebase Spark services inside their current limits. Static public images use **Firebase Hosting**, not Firebase App Hosting or Cloud Storage for Firebase. Firestore app-level copies are stored as application records, not paid managed database backups or point-in-time recovery. Never add billing, upgrade plans, enable a new paid service, or widen provider authorization to work around a limit. These are configuration and operating constraints, not a claim that all accounts have current unused quota.

Use official quota references for [Firebase pricing](https://firebase.google.com/pricing/), [Firebase Auth limits](https://firebase.google.com/docs/auth/limits), [Firestore free quotas](https://firebase.google.com/docs/firestore/pricing), [Firebase Hosting limits](https://firebase.google.com/docs/hosting/usage-quotas-pricing) and [Vercel Hobby](https://vercel.com/docs/plans/hobby). Account-specific billing plans and remaining quota must be checked in the relevant dashboards before enabling or testing a provider. Vercel Hobby is for [personal/non-commercial use](https://vercel.com/legal/terms).

- **Runtime/configured** does not mean tested or globally available. Inspect the actual environment and returned data.
- **Fallback/gated** requires explicit environment authorization and free-quota safety; preserve shared Redis reservations and stop thresholds for metered Geoapify requests.
- **Historical/experimental**: archived [Geoapify pilot receipts](docs/GEOAPIFY_PREVIEW_PILOT_RECEIPTS.md), [preview routing notes](docs/GEOAPIFY_PREVIEW_ROUTING.md), release evidence and old candidate descriptions document their own test dates and branches. They are not live usage reports or permission to restart a pilot.
- The scheduled source-audit workflow stages candidate event/holiday evidence as artifacts; global live samples require the explicit default-branch dispatch input. Review and regression are required before incorporating data.

## Release and recovery

The release label is independent of the npm package version. Main commits, ready previews and the production domain are separate facts; verify the exact deployed revision before describing anything as released. Keep the last known-good deployment and immutable artwork versions for rollback; never reset provider usage ledgers or delete user data as a rollback step. The [acceptance checklist](docs/ACCEPTANCE_CHECKLIST.md) and [release data checks](docs/RELEASE-DATA-CHECKLIST.md) distinguish synthetic test data, previews and production checks.

## Product and quality standards

- [Product requirements](docs/PRODUCT_REQUIREMENTS.md)
- [Protected capabilities](docs/PROTECTED_CAPABILITIES.md)
- [Design system](docs/DESIGN_SYSTEM.md)
- [Data quality standards](docs/DATA_QUALITY_STANDARDS.md)
- [Acceptance checklist](docs/ACCEPTANCE_CHECKLIST.md)
- [Change log](CHANGELOG.md)
