import unittest
from datetime import date
from unittest.mock import patch

from multistop import analyse, plan
from sample import cities, hash_key, manifest, REGIONS


class MultiStopTests(unittest.TestCase):
    def setUp(self):
        self.manifest = manifest(date(2026, 12, 17), "semester-v1", cities(), [])
        self.anchors = {"tokyo": {"country": "JP", "zone": "Asia/Tokyo",
                                  "source": "synthetic test", "labels": ["a", "b", "c", "d"],
                                  "points": [[35.68, 139.76], [35.69, 139.76],
                                             [35.70, 139.76], [35.71, 139.76]]}}
        self.plan = plan(self.manifest, self.anchors)
        self.walk = next(row for row in self.plan["cases"] if row["id"] == "tokyo" and row["mode"] == "walk")

    def pack(self, items):
        return dict(plan_hash=hash_key(self.plan), environment="fixture", build="abc",
                    checked_at="2026-12-17T07:00:00Z", observations=items)

    def test_preserves_six_continents_and_untested_denominator(self):
        self.assertEqual(self.plan, plan(self.manifest, self.anchors))
        report = analyse(self.plan, None)
        self.assertEqual(set(report["continents"]), set(REGIONS))
        self.assertTrue(all(row["selected_countries"] > 0 for row in report["continents"].values()))
        self.assertEqual(report["summary"]["selected_city_mode_pairs"], 40)
        self.assertEqual(report["summary"]["states"], {"not_attempted": 2, "no_reviewed_anchors": 38})
        self.assertIsNone(report["summary"]["complete_geometry_per_fully_attempted"])

    def test_distinguishes_partial_execution_from_failed_full_chain(self):
        key = self.walk["case_key"]
        failure = dict(case_key=key, leg=0, status="rate_limited")
        partial = analyse(self.plan, self.pack([failure]))
        self.assertEqual(partial["summary"]["states"]["partial_execution"], 1)
        self.assertEqual(partial["summary"]["fully_attempted_city_mode_pairs"], 0)
        complete = analyse(self.plan, self.pack([dict(failure, leg=i) for i in range(3)]))
        self.assertEqual(complete["summary"]["complete_geometry_per_fully_attempted"], {"numerator": 0, "denominator": 1})

    @patch("multistop.assess", return_value={"status": "verified_geometry", "distanceMetres": 200})
    def test_all_three_ordered_legs_required(self, check):
        key = self.walk["case_key"]
        report = analyse(self.plan, self.pack([dict(case_key=key, leg=i, status="response", body={}) for i in range(3)]))
        completed = next(row for row in report["cases"] if row["case_key"] == key)
        self.assertEqual(completed["distanceMetres"], 600)
        self.assertEqual(report["summary"]["complete_geometry_per_fully_attempted"], {"numerator": 1, "denominator": 1})
        self.assertEqual(check.call_args_list[1].args[1]["pairs"], ([35.69, 139.76], [35.70, 139.76]))

    def test_cannot_count_replayed_duplicate_or_wrong_city(self):
        entry = dict(case_key=self.walk["case_key"], leg=0, status="rate_limited")
        with self.assertRaises(ValueError):
            analyse(self.plan, self.pack([entry, entry]))
        with self.assertRaises(ValueError):
            analyse(self.plan, dict(self.pack([]), plan_hash="wrong"))
        self.anchors["tokyo"]["country"] = "AU"
        with self.assertRaises(ValueError):
            plan(self.manifest, self.anchors)
