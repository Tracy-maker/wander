from datetime import date
import unittest

from history import append
from probe import execute, check_agenda, check_places, check_route, check_weather, CAP
from sample import cities, manifest, MIX, REGIONS

DAY = date(2026, 12, 16)


class GlobalCoverage(unittest.TestCase):
    def setUp(self):
        self.cities = cities()
        self.first = manifest(DAY, '2026-W51', self.cities, [])
        self.by_id = {r["id"]: r for r in self.first["cases"]}

    def test_reproducible_stratified_and_returns_local_metadata(self):
        self.assertEqual(self.first, manifest(DAY, '2026-W51', self.cities[::-1], []))
        for pool, count in MIX.items():
            self.assertEqual(sum(r["pool"] == pool for r in self.first["cases"]), count)
        explore = [r for r in self.first["cases"] if r["pool"] == "explore"]
        self.assertEqual({r["region"] for r in explore[:6]}, set(REGIONS))
        self.assertEqual(len({r["id"] for r in self.first["cases"]}), 20)
        self.assertEqual(len({r["country"] for r in explore}), 10)
        self.assertEqual(explore[0]["id"], "guadalajara")
        self.assertEqual(self.by_id["fes"]["case_date"], "2026-12-22")

    def test_rotates_and_prioritizes_new_regions_with_same_seed(self):
        other = manifest(date(2026, 12, 23), '2026-W51', self.cities,
                         [{"as_of": DAY.isoformat(), "selected_ids": [r["id"] for r in self.first["cases"]]}])
        seen = {r["id"] for r in self.first["cases"] if r["pool"] == "explore"}
        self.assertTrue(all(r["id"] not in seen for r in other["cases"] if r["pool"] == "explore"))
        self.assertEqual([r["id"] for r in other["cases"] if r["pool"] == "regression"],
                         [r["id"] for r in self.first["cases"] if r["pool"] == "regression"])

    def test_offline_not_claimed_as_covered_and_history_merges(self):
        def fail(*_):
            self.fail("Offline run must never call network")
        report = execute(self.first, fetcher=fail)
        self.assertEqual(report["requests_used"], 0)
        self.assertTrue(all(row["attempted"] == 0 for row in report["per_feature"].values()))
        saved = append([], report)
        self.assertEqual(append(saved, report), saved)

    def test_bounded_budget_rate_limit_and_no_ai_calls(self):
        urls = []
        def limited(url, _):
            urls.append(url)
            return "rate_limited", None
        outcome = execute(self.first, True, CAP, limited)
        self.assertEqual(len({u.split("/")[2] for u in urls}), len(urls))
        self.assertEqual(len(urls), outcome["requests_used"])
        self.assertLessEqual(len(urls), CAP)
        self.assertTrue(all("/api/travel-agent" not in u for u in urls))
        self.assertEqual(outcome["per_feature"]["Pip"]["attempted"], 0)
        with self.assertRaises(ValueError):
            execute(self.first, True, CAP + 1, limited)

    def test_selective_unavailable_and_distinct_empty_and_invalid(self):
        row = self.by_id["porto"]
        d = date.fromisoformat(row["case_date"])
        body = {"sources": ["Ticket Fairy"], "events": [], "holidays": []}
        self.assertEqual(check_agenda(body, row, d, d)[0][0], "source_empty")
        self.assertEqual(check_agenda(dict(body, partial=True), row, d, d)[0][0], "partial_source")
        invalid = dict(body, holidays=[{"day": "2026-12-25", "name": "Christmas"}])
        self.assertEqual(check_agenda(invalid, row, d, d)[1][0], "logic_error")
        sparse = dict(body, events=[{"start": "2026-12-15", "end": "2026-12-19", "title": "X", "listedDates": ["2026-12-15", "2026-12-19"]}])
        self.assertEqual(check_agenda(sparse, row, d, d)[0][0], "logic_error")
        sparse["events"][0]["listedDates"].append("2026-12-16")
        self.assertEqual(check_agenda(sparse, row, d, d)[0][0], "scope_checked")
        located = {"source": "x", "places": [{"name": "in area", "latitude": row["latitude"], "longitude": row["longitude"]}]}
        self.assertEqual(check_places(located, row, 10)[0], "scope_checked")
        self.assertEqual(check_places({"source": "x", "places": [{"name": "wrong", "latitude": 1, "longitude": 1}]}, row, 10)[0], "logic_error")
        self.assertEqual(check_weather({"daily":{"time":[str(d)],"temperature_2m_max":[10]},"timezone":"invalid"}, row)[0], "logic_error")
        self.assertEqual(check_route({"status": "not_covered"}, row)[0], "region_not_covered")
        self.assertEqual(check_route({"status": "ok", "routes": [{"totalSeconds":12,"legs":[{}]}]}, dict(row,route_mode="walk"))[0], "logic_error")

    def test_route_marks_metric_presence_and_transit(self):
        route = {"totalSeconds": 120, "legs": [{"distance": 284, "mode": "WALK",
                 "geometrySource": "street_network", "legGeometry": {"points": "abc"}}]}
        data = {"status": "ok", "routes": [route]}
        self.assertIn("284 m", check_route(data, {"route_mode": "walk"})[1])
        del route["legs"][0]["distance"]
        self.assertIn("distance not verified", check_route(data, {"route_mode": "walk"})[1])
        route["legs"][0]["mode"] = "OTHER"
        self.assertEqual(check_route(data, {"route_mode": "transit"})[0], "source_empty")
        route["legs"][0]["mode"] = "BUS"
        self.assertEqual(check_route(data, {"route_mode": "transit"})[0], "scope_checked")

    def test_equal_request_cached_and_history_not_overwritten_by_offline(self):
        urls = []
        def unavailable(url, _):
            urls.append(url)
            return "temporarily_unavailable", None
        live = execute(self.first, True, 3, unavailable)
        self.assertEqual(len(urls), 3)
        self.assertEqual(live["per_feature"]["Currency"]["attempted"], len(self.first["cases"]))
        saved = append([], live)
        self.assertEqual(append(saved, execute(self.first)), saved)
