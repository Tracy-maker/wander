from datetime import date
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from snapshot_freshness import audit


class SnapshotFreshnessTests(unittest.TestCase):
    def test_check_date_and_listing_horizon_are_independent(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "file.json").write_text(json.dumps({
                "checkedOn": "2026-12-17", "expiresOn": "2026-12-30",
                "events": [{"date": "2026-12-25"}],
            }))
            result = lambda day: audit(root, date.fromisoformat(day))["snapshots"][0]
            self.assertEqual(result("2026-12-16")["status"], "not-yet-valid")
            self.assertEqual(result("2026-12-17")["status"], "refresh-due")
            self.assertEqual(result("2026-12-17")["daysUntilUnavailable"], 8)
            self.assertEqual(result("2026-12-25")["status"], "refresh-due")
            self.assertEqual(result("2026-12-26")["status"], "schedule-ended")
            self.assertEqual(result("2026-12-31")["status"], "snapshot-expired")

    def test_reviewed_visit_uses_end_not_opening_day_and_keeps_expiry(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "visits.json").write_text(json.dumps({
                "checkedOn": "2026-12-18", "expiresOn": "2027-01-01",
                "entries": [{"date": "2026-12-13", "verifiedSchedule": {
                    "from": "2026-12-13", "to": "2027-04-11",
                }}],
            }))
            result = audit(root, date(2026, 12, 18))["snapshots"][0]
            self.assertEqual(result["lastListingDay"], "2027-04-11")
            self.assertEqual(result["status"], "within-window")
            self.assertEqual(result["daysUntilUnavailable"], 14)
            self.assertEqual(audit(root, date(2027, 1, 2))["snapshots"][0]["status"], "snapshot-expired")

    def test_australian_reviewed_exact_dates_and_local_check_day(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            filename = root / "australia-reviewed-events.json"
            sample = {
                "checkedOn": "2026-12-29", "expiresOn": "2027-01-05",
                "cities": [{"entries": [
                    {"dates": ["2026-12-29", "2026-12-31"]},
                    {"dates": ["2027-01-05"]},
                ]}, {"entries": [{"dates": ["2026-12-30"]}]}],
            }
            filename.write_text(json.dumps(sample))
            result = lambda day: audit(root, date.fromisoformat(day))["snapshots"][0]
            self.assertEqual(result("2026-12-28")["status"], "not-yet-valid")
            self.assertEqual(result("2026-12-29")["status"], "refresh-due")
            self.assertEqual(result("2026-12-29")["lastListingDay"], "2027-01-05")
            self.assertEqual(result("2026-12-29")["records"], 3)
            self.assertEqual(result("2027-01-06")["status"], "snapshot-expired")
            for invalid in [
                ["2026-12-29", "2026-12-29"],
                ["2026-12-31", "2026-12-29"],
                ["2027-01-06"],
                ["2026-12-28"],
                [],
            ]:
                sample["cities"][0]["entries"][0]["dates"] = invalid
                filename.write_text(json.dumps(sample))
                self.assertEqual(result("2026-12-29")["status"], "invalid-snapshot")

    def test_estonia_monthly_adapter_and_missing_metadata(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "estonia-open.json").write_text(json.dumps({
                "checkedOn": "2026-12-15", "events": [{"event": {"end": "2027-01-10"}}]
            }))
            (root / "invalid.json").write_text('{"checkedOn":"2026-12-17","events":[{}]}')
            report = audit(root, date(2026, 12, 17))
            self.assertEqual(report["providerRequests"], 0)
            estonia, invalid = report["snapshots"]
            self.assertEqual(estonia["expiresOn"], "2027-01-19")
            self.assertEqual(estonia["lastListingDay"], "2027-01-10")
            self.assertEqual(estonia["status"], "within-window")
            self.assertEqual(invalid["status"], "invalid-snapshot")


if __name__ == "__main__":
    unittest.main()
