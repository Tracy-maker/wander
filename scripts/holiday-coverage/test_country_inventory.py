from datetime import date
import unittest

from country_inventory import inventory


def row(output, country):
    return next(c for c in output["countries"] if c["country"] == country)


TODAY = date(2026, 12, 15)


class CoverageInventoryTest(unittest.TestCase):
    def test_missing_artifacts_do_not_imply_missing_coverage(self):
        report = inventory(TODAY, [2026, 2027])
        self.assertEqual(report["summary"]["iso_countries_and_territories"], 249)
        self.assertEqual(report["summary"]["holiday_country_years"], {"unknown": 498})
        self.assertEqual(report["summary"]["event_country_rows"], {"unknown": 249})
        self.assertEqual(report["summary"]["transit_country_rows"], {"unknown": 249})

    def test_holiday_year_scopes_and_provenance_remain_separate(self):
        official = {"source": "https://example.invalid/official", "date": "2026-12-25"}
        baseline = {"schema": 1, "countryRows": [
            {"country": "ID", "year": 2026, "observations": [official]},
            {"country": "ID", "year": 2027, "observations": []},
            {"country": "AU", "year": 2026, "observations": []},
        ], "rows": [
            {"country": "AU", "year": 2026, "observations": [official]},
            {"country": "ID", "year": 2027, "observations": []},
        ]}
        result = inventory(TODAY, [2026, 2027], baseline)
        id26, id27 = row(result, "ID")["holidays"]
        self.assertEqual((id26["scope"], id26["country_only_entries"]), ("country-only-app-output", 1))
        self.assertEqual(id26["sources"], [official["source"]])
        self.assertEqual(id27["status"], "missing_source")
        self.assertEqual(row(result, "AU")["holidays"][0]["scope"], "representative-location-output")
        self.assertEqual(row(result, "JP")["holidays"][0]["status"], "unknown")

    def test_event_sample_cannot_bleed_into_unprobed_country(self):
        events = {"version": 1, "mode": "offline-source-routing-inventory", "rows": [
            {"country": "ID", "tier": "no-source-planned", "plannedProviders": [], "directories": ["dir"]},
            {"country": "AU", "tier": "global-fallback-only", "plannedProviders": ["Ticket Fairy"]},
            {"country": None, "tier": "additional-source-planned", "plannedProviders": ["Unresolved"]},
        ]}
        result = inventory(TODAY, [2026], events=events)
        self.assertEqual(row(result, "ID")["events"]["status"], "missing_source")
        self.assertEqual(row(result, "ID")["events"]["cities_with_click_through_directory"], 1)
        self.assertEqual(row(result, "AU")["events"]["provider_profiles"], {"global-fallback-only": 1})
        self.assertEqual(row(result, "AU")["events"]["scope"], "sampled-cities-only")
        self.assertEqual(row(result, "JP")["events"]["status"], "unknown")

    def test_route_freshness_requires_dated_evidence_and_has_exact_boundary(self):
        profile = {"country":"JP","region_id":"operator-pilot-1","region_code":"JP-13",
                   "source":"https://example.invalid","valid_through":None}
        routing = {"schema":1,"observed_on":"2026-12-15",
                   "manifest":{"version":1,"regions":[
                       {"id":"operator-pilot-1","modes":["walk","transit"]},
                       {"id":"implies-no-country","modes":["transit"]},
                       {"id":"roads-only","modes":["walk"]},
                   ]}, "mappings":[profile]}
        result = inventory(TODAY, [2026], routing=routing)
        self.assertEqual(row(result,"ID")["transit"]["status"], "unknown")
        self.assertEqual(row(result,"JP")["transit"]["profiles"][0]["freshness"], "unknown")
        self.assertEqual(row(result,"JP")["transit"]["status"], "configured")
        self.assertEqual(result["transit_manifest_regions"][0]["explicit_jurisdictions"], 0)
        self.assertEqual(len(result["transit_manifest_regions"]), 2)
        self.assertEqual(row(inventory(date(2026, 12, 16), [2026], routing=routing), "JP")["transit"]["status"], "unknown")
        profile["valid_through"] = TODAY.isoformat()
        with self.assertRaises(ValueError):
            inventory(TODAY, [2026], routing=routing)
        profile["validity_evidence"] = "https://example.invalid/feed-info"
        self.assertEqual(row(inventory(TODAY, [2026], routing=routing), "JP")["transit"]["status"], "configured")
        profile["valid_through"] = "2026-12-14"
        self.assertEqual(row(inventory(TODAY, [2026], routing=routing), "JP")["transit"]["status"], "source_stale")

    def test_explicitly_wrong_input_schema_fails(self):
        with self.assertRaises(ValueError):
            inventory(TODAY, [2026], baseline={"schema":1})
