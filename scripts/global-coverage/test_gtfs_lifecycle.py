import copy
from datetime import datetime, timedelta, timezone
from pathlib import Path
import unittest
from unittest.mock import patch
import sys
import json
from tempfile import TemporaryDirectory
from io import StringIO

import gtfs_catalog
from gtfs_lifecycle import audit, markdown, parse_instant, read_registry

ROOT = Path(__file__).resolve().parents[2]
REGISTRY = Path(__file__).with_name("gtfs-lifecycle.json")
NOW = parse_instant("2026-12-24T16:27:00Z")


def example():
    source = {"checkedAt": "2026-12-24T00:00:00Z", "sha256": "a" * 64,
              "serviceDates": ["2026-12-25", "2026-12-27", "2026-12-28"],
              "proofRef": "docs/data-audits/fixture-reviewed-feed.json", "timeZone": "Pacific/Auckland",
              "source": "official_https"}
    graph = {"checkedAt": source["checkedAt"], "builtAt": "2026-12-24T01:00:00Z",
             "clipPreparedOn": "2026-12-24", "sha256": "b" * 64,
             "serviceDates": source["serviceDates"].copy(),
             "sourceDigests": {"fixture-feed": source["sha256"]}, "proofRef": "docs/data-audits/fixture-graph.json"}
    return {"schemaVersion": 1, "providers": [{"id": "fixture-region", "timeZone": "Pacific/Auckland",
             "feeds": [{"id": "fixture-feed", "download": "https://example.org/gtfs.zip", "authority": "https://example.org/authority",
                        "licenseReference": "https://example.org/licence", "configuredIn": "fixtures/config.json",
                        "snapshot": source, "metadata": {"previous": None, "current": None}}],
             "graphPolicy": {"clipDays": 8, "maxAgeDays": 14, "futureRequestLimitDays": 45,
                             "configuredIn": "fixtures/config.json", "freshnessGuardIn": "fixtures/backend.py"},
             "deploymentObservation": {"observedOnUtc": "2026-12-24", "readyAt": "2026-12-24T02:00:00Z"},
             "graphSnapshot": graph}]}


def metadata(stamp="2026-12-24T00:00:00Z", etag='"one"', status=200):
    return {"checkedAt": stamp, "status": status, "etag": etag, "proofRef": "docs/data-audits/fixture-meta.json"}


class Lifecycle(unittest.TestCase):
    def test_real_configuration_and_unknown_dates_not_confused_with_inference(self):
        population = read_registry(REGISTRY)
        result = audit(population, NOW)
        p = {x["id"]: x for x in result["providers"]}
        self.assertEqual(set(p), {"tokyo", "melbourne", "perth"})
        for raw in population["providers"]:
            for feed in raw["feeds"]:
                self.assertIn(feed["download"], (ROOT / feed["configuredIn"]).read_text())
        for r in p.values():
            self.assertEqual(r["actualGraph"]["artifactStatus"], "unknown")
            self.assertEqual(r["actualGraph"]["window"]["status"], "unknown")
            self.assertTrue(all(x["artifactStatus"] == "unknown" for x in r["sources"]))
            self.assertTrue(r["reviewNeeded"])
            self.assertEqual(r["routeAvailability"], "not_checked")
        self.assertEqual(p["tokyo"]["expectedClipOnly"]["certainty"], "no_configured_clip")
        self.assertEqual(p["tokyo"]["lastRouteObservation"]["engineReadiness"], "cold_start_not_ready")
        self.assertEqual(p["melbourne"]["expectedClipOnly"]["end"], "2026-12-22")
        self.assertEqual(p["perth"]["expectedClipOnly"]["end"], "2026-12-24")
        self.assertEqual(p["melbourne"]["expectedClipOnly"]["status"], "expected_expired")
        # At this UTC instant, Perth is still 25 December locally.
        self.assertEqual(p["perth"]["localDate"], "2026-12-25")
        self.assertEqual(p["perth"]["expectedClipOnly"]["status"], "expected_expired")
        self.assertEqual([result[k] for k in ("liveRequests", "downloads", "builds", "deployments")], [0] * 4)

    def test_exact_three_day_warning_and_sparse_calendar(self):
        x = example(); r = audit(x, NOW)["providers"][0]
        self.assertEqual(r["localDate"], "2026-12-25")
        self.assertEqual(r["actualGraph"]["window"]["status"], "expires_soon")
        self.assertEqual(r["actualGraph"]["window"]["daysRemaining"], 3)
        self.assertTrue(r["actualGraph"]["window"]["todayHasService"])
        r = audit(x, NOW + timedelta(days=1))["providers"][0]
        self.assertFalse(r["actualGraph"]["window"]["todayHasService"])
        self.assertEqual(r["actualGraph"]["window"]["status"], "expires_soon")
        r = audit(x, NOW + timedelta(days=4))["providers"][0]
        self.assertEqual(r["actualGraph"]["window"]["status"], "expired")
        self.assertEqual(r["actualGraph"]["sourceIdentity"], "same_reviewed_sources")

    def test_expired_freshness_even_when_date_is_in_window(self):
        x = example(); p = x["providers"][0]
        p["graphPolicy"]["clipDays"] = None
        dates = ["2027-01-15"]
        p["feeds"][0]["snapshot"]["serviceDates"] = dates
        p["graphSnapshot"]["serviceDates"] = dates
        r = audit(x, parse_instant("2027-01-14T23:00:00Z"))["providers"][0]
        self.assertEqual(r["actualGraph"]["freshnessStatus"], "expired")
        self.assertEqual(r["sources"][0]["freshnessStatus"], "expired")
        self.assertTrue(r["reviewNeeded"])

    def test_changed_source_keeps_graph_evidence_separate(self):
        x = example(); f = x["providers"][0]["feeds"][0]
        f["snapshot"]["sha256"] = "c" * 64
        r = audit(x, NOW)["providers"][0]
        self.assertEqual(r["actualGraph"]["sourceIdentity"], "different_reviewed_sources")
        self.assertEqual(r["actualGraph"]["window"]["status"], "expires_soon")
        self.assertTrue(r["reviewNeeded"])
        f["snapshot"] = None
        self.assertEqual(audit(x, NOW)["providers"][0]["actualGraph"]["sourceIdentity"], "unknown")

    def test_graph_never_promotes_deployment_based_estimate(self):
        x = example(); x["providers"][0]["graphSnapshot"] = None
        r = audit(x, NOW)["providers"][0]
        self.assertEqual(r["actualGraph"]["window"]["status"], "unknown")
        self.assertEqual(r["expectedClipOnly"]["end"], "2026-12-31")

    def test_metadata_changed_unchanged_and_conditional_plan_never_executed(self):
        x = example(); m = x["providers"][0]["feeds"][0]["metadata"]
        m["previous"] = metadata()
        m["current"] = metadata("2026-12-24T10:00:00Z", '"two"')
        f = audit(x, NOW)["providers"][0]["sources"][0]["metadata"]
        self.assertEqual(f["status"], "changed")
        self.assertEqual(f["plan"]["conditionalHeaders"], ["If-None-Match"])
        self.assertFalse(f["plan"]["execute"])
        m["current"] = metadata("2026-12-24T10:00:00Z", None, 304)
        self.assertEqual(audit(x, NOW)["providers"][0]["sources"][0]["metadata"]["status"], "unchanged")
        m["previous"] = None
        self.assertEqual(audit(x, NOW)["providers"][0]["sources"][0]["metadata"]["status"], "unknown")

    def test_head_unknown_never_infers_download_outage_or_attempts_get(self):
        x = example(); m = x["providers"][0]["feeds"][0]["metadata"]
        m["current"] = metadata(status=404, etag=None)
        f = audit(x, NOW)["providers"][0]["sources"][0]
        self.assertEqual(f["metadata"]["status"], "metadata_unknown")
        self.assertEqual(f["artifactStatus"], "verified_metadata")
        self.assertFalse(f["metadata"]["plan"]["execute"])
        m["current"] = metadata(status=503, etag=None)
        self.assertEqual(audit(x, NOW)["providers"][0]["sources"][0]["metadata"]["status"], "metadata_unavailable")

    def test_future_window_not_mistaken_for_current_service(self):
        x = example(); p = x["providers"][0]
        for item in (p["feeds"][0]["snapshot"], p["graphSnapshot"]):
            item["serviceDates"] = ["2026-12-26", "2026-12-27"]
        r = audit(x, NOW)["providers"][0]
        self.assertEqual(r["actualGraph"]["window"]["status"], "future_window")
        self.assertFalse(r["actualGraph"]["window"]["todayHasService"])

    def test_last_modified_validator_and_stale_metadata(self):
        x = example(); m = x["providers"][0]["feeds"][0]["metadata"]
        m["previous"] = {**metadata(etag=None), "lastModified": "2026-12-22T00:00:00Z"}
        m["current"] = {**metadata("2026-12-24T10:00:00Z", None), "lastModified": "2026-12-23T00:00:00Z"}
        r = audit(x, NOW)["providers"][0]["sources"][0]["metadata"]
        self.assertEqual(r["status"], "changed")
        self.assertEqual(r["plan"]["conditionalHeaders"], ["If-Modified-Since"])
        self.assertEqual(audit(x, NOW + timedelta(days=1))["providers"][0]["sources"][0]["metadata"]["status"], "metadata_stale")

    def test_missing_versioned_proof_cannot_enter_cli_evidence(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "metadata.json"
            path.write_text(json.dumps(example()))
            with self.assertRaisesRegex(ValueError, "proof reference does not exist"):
                read_registry(path)

    def test_scope_changes_not_daily_timestamp_change_fingerprint(self):
        x = example()
        a = audit(x, NOW)
        self.assertEqual(a["attentionFingerprint"], audit(x, NOW + timedelta(minutes=5))["attentionFingerprint"])
        self.assertNotEqual(a["attentionFingerprint"], audit(x, NOW + timedelta(days=4))["attentionFingerprint"])

    def test_invalid_evidence_rejected_fail_safe(self):
        for key, value in (("sha256", "bad"), ("checkedAt", "2027-01-01T00:00:00Z"),
                           ("serviceDates", ["2026-12-25", "2026-12-25"]), ("proofRef", "../../outside.json")):
            x = example(); x["providers"][0]["feeds"][0]["snapshot"][key] = value
            with self.assertRaises(ValueError, msg=key): audit(x, NOW)
        x = example(); x["providers"][0]["graphSnapshot"]["serviceDates"] = ["2027-01-01"]
        with self.assertRaises(ValueError): audit(x, NOW)
        x = example(); x["providers"][0]["feeds"][0]["download"] = "https://example.org/feed?token=sample"
        with self.assertRaises(ValueError): audit(x, NOW)
        x = example(); x["providers"].append(copy.deepcopy(x["providers"][0]))
        with self.assertRaises(ValueError): audit(x, NOW)

    def test_cli_does_not_dispatch_any_fetch_refresh_build_or_stage(self):
        argv = ["gtfs_catalog.py", "lifecycle", str(REGISTRY), "--as-of", NOW.isoformat(), "--format", "markdown"]
        with patch.object(sys, "argv", argv), patch.object(sys, "stdout", new_callable=StringIO) as buf, \
             patch.object(gtfs_catalog, "refresh", side_effect=AssertionError("download forbidden")), \
             patch.object(gtfs_catalog, "build_opener", side_effect=AssertionError("network forbidden")), \
             patch.object(gtfs_catalog, "stage", side_effect=AssertionError("build forbidden")), \
             patch.object(gtfs_catalog, "match", side_effect=AssertionError("archive access forbidden")):
            gtfs_catalog.main()
            result = buf.getvalue()
        self.assertIn("expected_expired", result)
        self.assertIn("No publisher requests", result)
        self.assertIn("Unknown", markdown(audit(read_registry(REGISTRY), NOW)))


if __name__ == "__main__":
    unittest.main()
