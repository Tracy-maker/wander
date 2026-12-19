from datetime import date
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from rolling_holiday_catalogue import rolling_catalogue, write_atomic


class RollingHolidayTests(unittest.TestCase):
    def test_rolls_by_as_of_and_keeps_evidence_classes_separate(self):
        date_key = ("NZ", 2030, "2030-01-01", "public")
        evidence = {date_key: {"date": "2030-01-01", "name": "Official New Year", "review_status": "official_verified"}}
        generate = lambda _c, year: ({f"{year}-01-01": "Rule New Year", f"{year}-12-25": "Rule Christmas"}, "candidate_dates", [])
        result = rolling_catalogue(date(2029, 12, 31), 3, evidence, generate, ["NZ"])
        self.assertEqual(list(result["years"]), ["2029", "2030", "2031", "2032"])
        inserted = result["years"]["2030"]["NZ"]
        self.assertEqual(inserted["official"][0]["name"], "Official New Year")
        self.assertEqual([row["name"] for row in inserted["unconfirmed_rules"]], ["Rule Christmas"])
        self.assertEqual(result["years"]["2032"]["NZ"]["official"], [])
        self.assertEqual(result["summary"]["2029"]["countries_with_official_rows"], 0)

    def test_refuses_bad_leap_day_or_rule_failure(self):
        with self.assertRaises(ValueError):
            rolling_catalogue(date(2030, 1, 1), 5, {},
                              lambda *_: ({"2030-02-29": "Invalid"}, "candidate_dates", []), ["NZ"])
        with self.assertRaises(RuntimeError):
            rolling_catalogue(date(2035, 1, 1), 3, {},
                              lambda *_: ({}, "provider_error", ["unknown"]), ["NZ"])

    def test_bounded_supported_horizon(self):
        result = rolling_catalogue(date(2098, 1, 1), 5, {},
                                   lambda *_: ({}, "unsupported", []), ["NZ"])
        self.assertEqual(list(result["years"]), ["2098", "2099"])
        self.assertEqual(result["summary"]["2099"]["rule_states"], {"unsupported": 1})

    def test_failed_write_keeps_previous_review_snapshot(self):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "review.json"
            write_atomic(target, {"status": "previous"})
            with patch.object(Path, "replace", side_effect=OSError("disk full")):
                with self.assertRaises(OSError):
                    write_atomic(target, {"status": "new"})
            self.assertEqual(json.loads(target.read_bytes()), {"status": "previous"})
            self.assertEqual(list(target.parent.iterdir()), [target])
