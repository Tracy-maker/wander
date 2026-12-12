# WanderWhiz measurement plan

## What ships in My Trip

Trip history and spending insights are computed in the browser from plans, finished-trip reports and expense entries already available there. Opening these views does not create an event, call an analytics service or add tracking data to Firestore. This is a private review of the records available on that device, not a cross-device or product-wide dashboard. Explicitly finished trips count as finished; merely passing the trip date never counts. Only actual expenses explicitly linked to a trip and paid in the plan’s currency count against that trip budget. Currency amounts are never summed together or converted using guessed rates. “None logged” is not proof that no money was spent.

## Proposed operator measures, not currently collected

First, run a short observed usability session with volunteers using synthetic data. Ask participants before recording anything, collect no contact or trip details in the results, and report both the counts and the size of the test group. Start with:

| Question | Measure | Caveat |
| --- | --- | --- |
| Can someone turn an idea into a usable day plan? | Test attempts that find a place and save it to a chosen day / started tasks. Record time-to-save and where people got stuck. | Keep manual and Pip paths separate. No page exit implies failure. |
| Do people reach a trip recap? | Volunteers who start, mark a stop visited and archive a trip / participants given the recap task. | Use simulated days; don’t infer participation from calendar dates or product usage. |
| Does Pip recommend useful options? | Verified place accuracy, valid/editable plan output, and positive usefulness responses / evaluated synthetic prompts, with separate denominators. | Manually check sample places against their stated source. A response is not automatically correct. |
| Can the app recover from a failure? | Count synthetic tabletop scenarios passed when one provider or API is unavailable. Separately measure latency and failure rate using conditional operational checks. | Synthetic health is not production traffic. Never include prompts, search terms, coordinates or provider secrets in measurements. |

An operator dashboard should not ship until there is a real use case, verified collection, and a privacy review. If later approved, analytics must be off by default with a plain-language opt-in separate from sign-in and cloud backup. A first version may keep temporary counters only within a consenting open tab, then submit a bounded set of fixed event names and broad outcome/latency buckets. Never submit personal trips, destinations, expense amounts, identifiers, IP-derived profiles, location, raw notes or chat. Disable collection immediately when opted out, do not replay pre-consent events, suppress tiny result groups, and set a short documented retention period. There is no paid analytics vendor or live adoption claim in this change.
