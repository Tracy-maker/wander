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
