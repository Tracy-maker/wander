from datetime import date, datetime, timezone
import json
import unittest

from refresh_municipal_candidate import build_candidate

TODAY = date(2026, 12, 17)
BASE = {"sourceUpdatedOn": "2026-12-15", "events": []}
ROW = ('title,guid,link,parknames,location,starttime,endtime,categories,coordinates\n'
       'Fixture recital,123456,http://www.nycgovparks.org/events/2026/12/19/concert,Central Park,Test stage,'
       '2026-12-19T16:00:00.000,2026-12-19T17:00:00.000,Music,"40.77, -73.96"\n').encode()


def metadata(**changes):
    return json.dumps({"id": "w3wp-dpdi", "attribution": "Department of Parks and Recreation (DPR)",
                       "publicationStage": "published", "rowsUpdatedAt": int(datetime(2026, 12, 16, 15, tzinfo=timezone.utc).timestamp()),
                       **changes}).encode()


class NycCandidateTests(unittest.TestCase):
    def test_new_and_unchanged_city_publication(self):
        staged, report = build_candidate("nyc-parks", metadata(), ROW, BASE, TODAY)
        self.assertEqual(report["status"], "manual-review-required")
        self.assertEqual(staged["events"][0]["date"], "2026-12-19")
        self.assertTrue(staged["events"][0]["url"].startswith("https://www.nycgovparks.org/"))
        self.assertEqual(staged["expiresOn"], "2026-12-20")
        same, report = build_candidate("nyc-parks", metadata(), None, staged, TODAY)
        self.assertIsNone(same)
        self.assertEqual(report["status"], "unchanged-source-date")

    def test_bad_source_or_ambiguous_rows_fail_closed(self):
        with self.assertRaisesRegex(ValueError, "provenance"):
            build_candidate("nyc-parks", metadata(publicationStage="unpublished"), ROW, BASE, TODAY)
        for invalid in (ROW.replace(b"/19/concert", b"/20/concert"),
                        ROW.replace(b"2026-12-19T17:00", b"2026-12-20T17:00"),
                        ROW.replace(b"Fixture recital", b"Postponed - concert"),
                        ROW.replace(b"40.77", b"35.00"),
                        ROW.replace(b"16:00:00.000", b"16:00:00.000Z")):
            with self.assertRaises(ValueError):
                build_candidate("nyc-parks", metadata(), invalid, BASE, TODAY)


if __name__ == "__main__":
    unittest.main()
