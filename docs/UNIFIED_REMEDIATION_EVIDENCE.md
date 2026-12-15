# Unified remediation: reconciliation and release status

Do not use this work record as a release approval. Keep [the acceptance checklist](ACCEPTANCE_CHECKLIST.md) open until each gate has fresh, exact-candidate evidence. Production baseline: `47a441dec15d382ec2380bd5b59d336269e52435`; protected original domain `wander-liard.vercel.app`. Candidate work stays isolated from production Firestore, user data, provider credentials and the production alias.

| Input | Disposition |
| --- | --- |
| #145 | With provenance, country/region boundaries and effective dates: Spain BOE and Taiwan DGPA coverage; optional nearby events are distinct from the local Agenda. Integrate Stays link without affecting selected date. Not a claim of verified dates everywhere. |
| #146 → #147 | Combined endpoint/city guards and Pip draft actions while preserving workspace state and current routes. Include tests for standalone journeys, held arrival, and cache isolation/device clear in the candidate run. |
| #148 | Preserve unavailable, unsupported, timeout and no verified path as distinct results; draw confirmed geometry only and show no unsupported day total. Singapore integration fixture is not live coverage. |
| #149 | Use verified current equivalents of calendar toolbar grouping, accessible map view/fullscreen, field retention and Plan settings. No whole-file overwrite. |
| #153 | Retain historic capability freeze and isolated test specifications. New workspace derived from main, not the scroll anchors or an older hosted preview. |
| #154–156 | Use #157 integrated versions, including stale restore guard, known fail-closed notices, rotating audit history repair, and stable keyboard/drag map surface. Do not reapply originals. |
| #157 | Exact `67ea018ef8bcb4b5881be11e7523338582eb7515`: its Verify and Holiday Coverage audit passed; combined draft is tested separately. |
| #158 | Exact `c720f858f28f9b582f50ecd92128ea3de97d47de`: main-based independent My Trip views, in-trip spending, memories, current-rate display and first deterministic What If scenarios. Keep both updated name/focus navigation and lazy-load test assertions in integrated branch. |
| Explore / stays | Stable city and provider pipeline with five categories and contextual filters; actual browser evidence paired with stable. Signed-up or booked accommodation remains outside scope. |

## Unmet release gates to date

- Isolated Firebase emulator and synthetic test profiles are not proof of hosted email/account flow or independent preview credentials. Production rules and user data must not be exposed to resolve this. Real read-only route and fallback Pip credentials are not verified for the integrated candidate.
- Old itinerary edits/exports silently drop unknown accommodation fields; existing cloud sync rejects unsupported variants. The multiple-stay model is not exposed as a product editor until versioned persistence, safe restore and account erasure tests pass. Keep the existing text-based accommodation fields.
- Independent Sleep More and Slow Down are implemented. Other simulation choices should not fabricate successful routes, prices or weather; recognize current availability, remaining constraint adapters and data requirements. Current FX conversion is not full-lifecycle historical FX and does not backfill old receipts.
- Small sampled cases do not establish global coverage. Record stage, exact candidate, fixture versus live evidence, actual result and reason for any skipped test.

## My Trip priority acceptance follow-up

- Vercel read-only check, 16 December 2026: production explicitly listed Tokyo, Melbourne, and Perth and all three mode types. The unified preview at `b1ecf487ea7a49a7adb4861e9b8fc1db9b45bb56` returned HTTP 200 with an empty regions array. That is an unconfigured preview; neither endpoint observation proves all modes and dates work in production.
- Separate isolated, loopback-only Perth test used the existing real OSM network, published Transperth GTFS snapshot (15–24 December 2026), OpenTripPlanner 2.9, the Python service and the Node gateway. No production permissions or user data were accessed. A phone-width Chromium run used three named public places (Perth Station, Elizabeth Quay and Kings Park); real route API results were not intercepted or fabricated. It obtained ten actual route responses through mode selection, reordering of all legs, changing the travel date and opening a different trip; tested road paths recorded street-network geometry, transit paths included GTFS operator shapes. The rest of the browser network, including basemap visuals, was isolated. Do not extrapolate this to other places or dates.
- An independently verified five-stop Perth run had four real road legs in each road mode. Two transit date samples returned verified train/bus shapes. A route outside published transit dates was not displayed. The day transit panel estimates separate legs at a reference time; it is **not a connected multi-stop timetable**.
- A local engine and an independent browser fixture are useful but do not satisfy hosted integration. A securely scoped, non-production Vercel routing configuration is still required for hosting acceptance. There is also no verified isolated hosted Firebase/Pip setup. The unified branch must preserve and report these gates; do not promote it to production.
