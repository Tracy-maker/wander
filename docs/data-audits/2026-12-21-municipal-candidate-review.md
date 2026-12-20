# Brisbane and NYC published-event candidate review · 21 December 2026 AEDT

The existing reusable municipal refresh adapter generated two new **review-only** candidates. No runtime snapshot or production release was changed. Compare the same source revision/dates; never count pending or rejected rows as live coverage.

| Publisher | Current rows | Candidate rows | New/date rows | Outcome |
|---|---:|---:|---:|---|
| Brisbane City Council | 207 | 240 | 46 | Reject batch pending review: 12 Museum of Brisbane proposed dates on Dec 25, Dec 26 and Jan 1 conflict with organizer closure; 34 other new/date rows still need review. |
| NYC Parks | 140 | 150 | 29 | Reject batch pending review: 2 basketball clinic candidate dates on Dec 25 and Jan 1 conflict with all recreation centres closed; 2 Jan 1/Jan 3 Open Call to Artists dates are a submission invitation, not a public exhibition; 25 other new/date rows still need review. |

Official organizer evidence:
- [Museum of Brisbane What's On](https://www.museumofbrisbane.com.au/whats-on/) and [contact/opening hours](https://www.museumofbrisbane.com.au/contact/) show the three holiday closure dates.
- [Constance Baker Motley Recreation Center](https://nycgovparks.org/facilities/recreationcenters/b126) lists the recreation centre closure dates.
- [Bayside Historical Society 26th Annual Winter Art Show](https://www.baysidehistorical.org/events-1/26th-annual-winter-art-show) advertises the actual Feb 3–Mar 7 exhibition, not the January application invitation.

Old approved snapshots do not contain these erroneous new closure-specific rows. Retain the existing reviewed snapshots and their original expiry checks; do not extend expiry or imply freshness solely from a candidate feed timestamp. At expiry existing stale-data handling applies. Next maintenance: reusable organizer closure, public-session vs call-for-submissions, date/recurrence and provenance review before enabling any candidate changes; no city-specific bypasses.
