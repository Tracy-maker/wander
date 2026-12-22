# The TypeScript boundary

Application components, domain utilities and server route implementations are TypeScript (`.ts`, `.tsx`, `.mts`). The build, environment allowlist, release checks, operations reporting, styling configuration and local API route table are also type-checked.

Three cases must not be confused with handwritten application JavaScript:

- Vite emits browser JavaScript under `build/static/js`. Browsers execute this output; it is not source to convert.
- The six Vercel route entry files under `api/` only re-export the corresponding ESM bundle. `npm run build:api` emits the bundles from typed handlers under `server/runtime/`, before Vercel traces the functions. Preserve these file boundaries and existing import names unless the hosted packaging is revalidated.
- The small `.mjs` source bridges under `src/utils/` and `server/` re-export the existing TypeScript modules and preserve public/internal import paths across the Vite/Node toolchains. The JavaScript bridges contain no business rules. Internal callers of currency formatting and the Weather fetcher now import their TypeScript modules directly; their old bridges were removed after those callers and tests moved together.

This migration adopts TypeScript for fourteen existing test files, including an isolated browser regression. Older fixtures still run unchanged in JavaScript for now. Convert those by behavior group and type-check their request, data and browser fixtures; do not just rename files or silence checks. Unit and browser runners include both old and new extensions during the transition.

`npm run typecheck` checks app, server, tooling and migrated unit tests. After installing the nested Playwright dependencies, `npm run typecheck:browser` checks the TypeScript browser tests. Verification runs on the existing Node 22 CI line.
