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

    def test_lane_denominators_and_geometry_grounding_without_network(self):
        # Minimal synthetic gateway bodies, not a live route or GPS trajectory.
        def encoded(points):
            last = [0, 0]
            chars = []
            for point in points:
                for axis, number in enumerate(point):
                    scaled = round(number * 100_000)
                    delta = scaled - last[axis]
                    last[axis] = scaled
                    value = ~(delta << 1) if delta < 0 else delta << 1
                    while value >= 32:
                        chars.append(chr((32 | (value & 31)) + 63))
                        value >>= 5
                    chars.append(chr(value + 63))
            return "".join(chars)

        observations = []
        for ix, leg in enumerate(self.walk["requests"]):
            local_date = leg["date"]
            observations.append({
                "case_key": self.walk["case_key"], "leg": ix,
                "status": "response", "body": {"status": "ok", "region": "synthetic",
                  "routes": [{"leaveAt": local_date + "T09:00:00+09:00",
                              "arriveAt": local_date + "T09:20:00+09:00", "totalSeconds": 1200,
                              "legs": [{"mode": "WALK", "geometrySource": "street_network",
                                        "distance": 1200,
                                        "legGeometry": {"points": encoded([leg["origin"], leg["destination"]])}}]}]}
            })
        report = analyse(self.plan, self.pack(observations))
        lanes = report["lanes"]
        self.assertEqual([lanes[k]["selected_city_mode_pairs"] for k in ("regression", "explore", "edge")],
                         [12, 20, 8])
        self.assertEqual(lanes["regression"]["complete_geometry_per_fully_attempted"],
                         {"numerator": 1, "denominator": 1})
        self.assertIsNone(lanes["regression"]["hosted_complete_geometry_per_fully_attempted"])
        self.assertIsNone(lanes["explore"]["complete_geometry_per_fully_attempted"])
        self.assertIsNone(lanes["edge"]["complete_geometry_per_fully_attempted"])
        self.assertEqual(next(row for row in report["cases"] if row["case_key"] == self.walk["case_key"])["distanceMetres"], 3600)
        # 200-equivalent success payload and a URL aren't legitimate geometry.
        observations[1]["body"]["routes"][0]["legs"][0]["legGeometry"]["points"] = "https://example.invalid/directions"
        report = analyse(self.plan, self.pack(observations))
        self.assertEqual(report["lanes"]["regression"]["complete_geometry_per_fully_attempted"],
                         {"numerator": 0, "denominator": 1})
        self.assertIsNone(next(row for row in report["cases"] if row["case_key"] == self.walk["case_key"])["distanceMetres"])
