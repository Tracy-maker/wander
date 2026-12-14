import unittest
from audit_holiday_coverage import ISO_CODES, audit, compare

class CoverageTest(unittest.TestCase):
    def test_country_catalog_has_all_iso_entries(self):
        self.assertEqual(len(set(ISO_CODES)), 249)

    def test_shared_country_keeps_missing_city_visible(self):
        day = "2026-12-25"
        samples = [
            {"sample":"Jakarta", "zone":"Asia/Jakarta", "days":[day]},
            {"sample":"Denpasar", "zone":"Asia/Makassar", "days":[]},
        ]
        row = compare("ID", 2026, samples, {day:"Christmas"}, "candidate_dates", [])
        self.assertEqual(row["status"], "candidate_gaps_in_samples")
        self.assertEqual(row["candidate_gaps"], [
            {"date":day, "name":"Christmas", "status":"unverified", "missing_in_samples":1}
        ])
        self.assertEqual(row["samples_without_app_dates"], [{"name":"Denpasar", "zone":"Asia/Makassar"}])

    def test_empty_or_failed_providers_do_not_mean_no_holidays(self):
        for state in ("unsupported","no_candidate_dates","provider_error"):
            self.assertEqual(compare("ID",2026,[],{},state,["uncertain"])["status"],state)

    def test_positive_date_match_does_not_certify_coverage(self):
        day = "2026-12-25"
        row = compare("ID",2026,[{"sample":"Jakarta","zone":"Asia/Jakarta","days":[day]}],
                      {day:"Christmas"},"candidate_dates",[])
        self.assertEqual(row["status"],"no_candidate_gaps_not_verified")

    def test_missing_baseline_fails_instead_of_faking_gaps(self):
        with self.assertRaisesRegex(ValueError, "missing rows"):
            audit({"schema":1,"years":[2026],"rows":[]},[2026],["ID"],lambda *_: ({}, "unsupported", []))

if __name__ == "__main__":
    unittest.main()
