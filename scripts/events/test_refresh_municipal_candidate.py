from datetime import date
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

from refresh_municipal_candidate import SOURCES, build_candidate, publication
from test_municipal_events import madrid_export


def metadata(day):
    return f'<table><tr><th>Fecha de actualización</th><td>{day} de diciembre de 2026</td></tr></table>'.encode()


class RefreshCandidateTests(unittest.TestCase):
    def test_date_must_be_unambiguous(self):
        self.assertEqual(publication(metadata(17), SOURCES["madrid"]["publication"], "Europe/Madrid")[0], date(2026, 12, 17))
        for value in (b"<html>yesterday</html>", metadata(16) + metadata(17), metadata(39)):
            with self.assertRaises(ValueError):
                publication(value, SOURCES["madrid"]["publication"], "Europe/Madrid")

    def test_new_publisher_date_yields_review_not_publication(self):
        current = {"sourceUpdatedOn": "2026-12-16", "events": []}
        args = ("madrid", metadata(17), madrid_export(), current, date(2026, 12, 17))
        staged, result = build_candidate(*args)
        self.assertEqual(result["status"], "manual-review-required")
        self.assertEqual(result["newOrChangedDateRows"], 1)
        self.assertEqual(staged["sourceUpdatedOn"], "2026-12-17")
        self.assertEqual(current["sourceUpdatedOn"], "2026-12-16")
        same, report = build_candidate("madrid", metadata(16), madrid_export(), current, date(2026, 12, 17))
        self.assertIsNone(same)
        self.assertEqual(report["status"], "unchanged-source-date")
        with self.assertRaisesRegex(ValueError, "older"):
            build_candidate("madrid", metadata(15), madrid_export(), current, date(2026, 12, 17))

    def test_offline_cli_creates_only_separate_review_directory(self):
        script = Path(__file__).with_name("refresh_municipal_candidate.py")
        with tempfile.TemporaryDirectory() as tmp:
            workspace = Path(tmp)
            scripts = workspace / "scripts/events"
            scripts.mkdir(parents=True)
            staged_script = scripts / script.name
            shutil.copyfile(script, staged_script)
            shutil.copyfile(script.with_name("stage-municipal-events.py"), scripts / "stage-municipal-events.py")
            snapshots = workspace / "server/events/data"
            snapshots.mkdir(parents=True)
            shutil.copyfile(script.with_name("event_feed_parsers.py"), scripts / "event_feed_parsers.py")
            shutil.copyfile(script.with_name("event_source_registry.py"), scripts / "event_source_registry.py")
            shutil.copyfile(script.parents[2] / "server/events/source-registry.json", snapshots.parent / "source-registry.json")
            current = snapshots / "madrid-municipal-events.json"
            fixture = '{"sourceUpdatedOn":"2026-12-16","events":[]}'
            current.write_text(fixture)
            meta, export, candidate = (workspace / name for name in ("meta.html", "events.json", "candidate"))
            meta.write_bytes(metadata(17))
            export.write_bytes(madrid_export())
            run = [sys.executable, "-B", str(staged_script), "--checked", "2026-12-17",
                   "--metadata-html", str(meta), "--export", str(export), "--output-dir", str(candidate)]
            subprocess.run(run, check=True, capture_output=True)
            self.assertFalse(json.loads((candidate / "review.json").read_text())["published"])
            self.assertTrue((candidate / "madrid-municipal-events.json").is_file())
            rejected = subprocess.run(run, check=False, capture_output=True)
            self.assertNotEqual(rejected.returncode, 0)
            self.assertTrue((candidate / "madrid-municipal-events.json").is_file())
            fail_destination = workspace / "failed-candidate"
            export.write_bytes(b'{"@graph": []}')
            malformed = subprocess.run(run[:-1] + [str(fail_destination)], check=False, capture_output=True)
            self.assertNotEqual(malformed.returncode, 0)
            self.assertFalse(fail_destination.exists())
            self.assertEqual(current.read_text(), fixture)


if __name__ == "__main__":
    unittest.main()
