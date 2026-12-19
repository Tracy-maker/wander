from datetime import date
import json
import unittest
from urllib.parse import parse_qs, urlsplit

from refresh_south_tyrol_candidate import candidates, review

DAY = date(2026, 12, 18)
RID = "A" * 32


def row(**changes):
    return {"Id": RID, "Shortname": "Workshop", "LicenseInfo": {"License": "CC0", "ClosedData": False},
            "LastChange": "2026-12-01T11:11:11+00:00", "Latitude": 46.5, "Longitude": 11.5,
            "LocationInfo": {"MunicipalityInfo": {"Id": "B"*32}}, "Active": True, "OdhActive": True,
            "EventDate": [{"From": "2026-12-19T00:00:00", "To": "2026-12-19T00:00:00", "Cancelled": "0"}],
            **changes}


def data(*rows):
    return json.dumps({"Items": rows, "TotalResults": len(rows)}).encode()


class SouthTyrolReviewTest(unittest.TestCase):
    def test_ranges_cancellations_and_closed_data_are_not_exact_candidates(self):
        for candidate in [
            row(LicenseInfo={"License": "CC0", "ClosedData": True}),
            row(LicenseInfo={"License": "Restricted", "ClosedData": False}),
            row(Longitude=12.61), row(OdhActive=False),
            row(EventDate=[{"From": "2026-12-19T00:00:00", "To": "2026-12-20T00:00:00", "Cancelled": "0"}]),
            row(EventDate=[{"From": "2026-12-19T00:00:00", "To": "2026-12-19T00:00:00", "Cancelled": "0", "IsCancelled": True}]),
        ]:
            with self.subTest(candidate=candidate):
                self.assertEqual(candidates(data(candidate), DAY, date(2026, 12, 31))[0], {})

    def test_three_bounded_calls_and_no_publication(self):
        calls = []
        def fetch(url, limit, accept):
            self.assertEqual(urlsplit(url).hostname, "tourism.api.opendatahub.com")
            self.assertEqual(accept, "application/json")
            self.assertLessEqual(limit, 1_000_000)
            params = parse_qs(urlsplit(url).query)
            calls.append(params)
            return data(row())
        previous = [{"id": RID, "date": "2026-12-19", "lat": 46.5, "lng": 11.5, "updatedOn": "2026-12-01"}]
        report = review(DAY, previous, fetch)
        self.assertFalse(report["published"])
        self.assertEqual(len(calls), 3)
        self.assertEqual([p["pagesize"] for p in calls], [["1"], ["10"], ["10"]])
        self.assertEqual(calls[0]["idlist"], [RID])
        self.assertEqual(len(report["candidates"]), 1)
        self.assertEqual(report["previousSessions"][RID+":2026-12-19"], "publisher-session-matches")
        previous[0]["lng"] += .02
        self.assertEqual(review(DAY, previous, fetch)["previousSessions"][RID+":2026-12-19"], "review-missing-or-changed")

    def test_oversized_or_partial_source_is_not_success(self):
        with self.assertRaises(ValueError):
            candidates(data(*[row()]*11), DAY, DAY)
        with self.assertRaises(ValueError):
            review(DAY, [], lambda *_: b'{"TotalResults":8, "Items":[')
