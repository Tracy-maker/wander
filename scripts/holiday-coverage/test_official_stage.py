from copy import deepcopy
from datetime import date
import json
from pathlib import Path
import unittest

from stage_official_holidays import stage, unique_fields

DATA = Path(__file__).parent
DAY = "2026-12-17"

class OfficialStageTest(unittest.TestCase):
    def setUp(self):
        self.registry = json.loads((DATA/"national-authorities.json").read_text())
        self.evidence = json.loads((DATA/"official-snapshots"/"bt-2026.json").read_text())
        self.report = {"schema":1,"status":"unverified_audit","rows":[{
            "country":"BT","year":2026,"sample_count":1,"status":"no_app_dates_in_samples",
            "samples_without_app_dates":[{"name":"Thimphu","zone":"Asia/Thimphu"}],
            "candidate_gaps":[{"date":DAY,"name":"National Day","status":"unverified","missing_in_samples":1}]
        }]}
        self.baseline = {"schema":1,"years":[2026],"rows":[{
            "country":"BT","year":2026,"sample":"Thimphu","zone":"Asia/Thimphu","days":[],"observations":[]
        }]}

    def run_stage(self, evidence):
        return stage(self.report,self.baseline,self.registry,evidence,today=date(2026,12,14))

    def test_bhutan_candidate_stays_unverified_until_official_evidence(self):
        first = self.run_stage([])
        self.assertEqual(first["runtime_candidates"],[])
        self.assertEqual(first["review_queue"][0]["pending_candidates"][0]["date"],DAY)
        self.assertEqual(first["review_queue"][0]["pending_candidates"][0]["review_status"],"needs_official_source")
        second = self.run_stage([self.evidence])
        self.assertEqual(second["review_queue"],[])
        row = second["runtime_candidates"][0]
        self.assertEqual((row["date"],row["kind"],row["scope"]),(DAY,"public","national"))
        self.assertIn("moha.gov.bt/",row["source_url"])
        self.assertEqual(row["stage_status"],"official_evidence_reviewable_not_published")

    def test_different_sources_and_types_do_not_make_date_match_official(self):
        official = self.evidence["rows"][0]
        seen = {"date":DAY,"name":official["name"],"kind":"collective-leave","source":official["source_url"]}
        self.baseline["rows"][0]["observations"] = [seen]
        self.assertEqual(len(self.run_stage([self.evidence])["runtime_candidates"]),1)
        seen["kind"] = "public"
        seen["source"] = "https://www.moha.gov.bt/another-calendar"
        self.assertEqual(len(self.run_stage([self.evidence])["runtime_candidates"]),1)
        seen["source"] = official["source_url"]
        done = self.run_stage([self.evidence])
        self.assertEqual(done["runtime_candidates"],[])
        self.assertEqual(len(done["matching_app_samples"]),1)

    def test_collective_leave_is_exported_separately_and_does_not_confirm_a_public_guess(self):
        row = self.evidence["rows"][0]
        row["kind"] = "collective-leave"
        result = self.run_stage([self.evidence])
        self.assertEqual(result["runtime_candidates"][0]["kind"],"collective-leave")
        self.assertEqual(result["review_queue"][0]["pending_candidates"][0]["date"],DAY)

    def test_explicit_official_rows_need_not_exist_in_rule_library(self):
        self.report["rows"][0]["candidate_gaps"] = []
        self.assertEqual(len(self.run_stage([self.evidence])["runtime_candidates"]),1)

    def test_wrong_host_bad_date_scope_provisional_and_duplicates_fail(self):
        for field, value in (
            ("source_url","https://www.moha.gov.bt.example.org/file"),
            ("source_url","https://attacker@www.moha.gov.bt/file"),
            ("date","2026-02-29"),("date","2027-12-17"),("checked_on","2026-12-15"),
            ("review_status","candidate"),("kind","provisional-public"),
        ):
            with self.subTest(field=field,value=value):
                changed = deepcopy(self.evidence)
                changed["rows"][0][field] = value
                with self.assertRaises(ValueError):
                    self.run_stage([changed])
        changed = deepcopy(self.evidence)
        changed["scope"] = "city"
        with self.assertRaises(ValueError):
            self.run_stage([changed])
        with self.assertRaisesRegex(ValueError, "conflicting"):
            self.run_stage([self.evidence, self.evidence])
        with self.assertRaisesRegex(ValueError, "duplicate JSON field"):
            json.loads('{"country":"BT","country":"ID"}',object_pairs_hook=unique_fields)
