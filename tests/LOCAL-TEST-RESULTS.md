# Local Verification Results

Base repository: Tracy-maker/wander, commit 8fdac993ed3e11e5e2b3a11310935a4f3ecedaf4.

| Check | Result | Evidence |
| --- | --- | --- |
| Node tests | 33 passed, 0 failed | `npm run test:unit` |
| JavaScript and JSX syntax | 32 files parsed, no syntax diagnostics | TypeScript parser, not a full build or type check |
| CSS and JSON | Parsed | PostCSS and JSON parser |
| Node HTTP service | Started; local health and error responses passed | Server tests |
| Production React build | Blocked | `react-scripts: not found`; npm registry DNS resolution failed with EAI_AGAIN |
| Chromium browser regression | Not Run | Requires full dependency install and build |
| Live weather, map and account services | Not Run | External network and account configuration required |
| Live AI model | Not Run | Server-side API credentials and model access required |
| GitHub commit and deployment | Not Run | GitHub integration returned 403 for Wander branch creation; write access was not granted |

These results cover the prepared overlay and isolated fixtures, not an installed or deployed production site. The GitHub workflow is included to complete the full-build and browser gates when the repository is accessible.
