from copy import deepcopy
import csv
from datetime import date
import io
import json
from pathlib import Path
from runpy import run_path
import unittest

HERE = Path(__file__).parent
STAGE = run_path(str(HERE / "stage-regional-csv.py"))["stage"]
PROFILE = json.loads((HERE / "review-profiles/quebec-tourism.json").read_text())


def source(rows):
    fields = list(PROFILE["fields"].values()) + list(PROFILE["equals"]) + ["Courriel"]
    buffer = io.StringIO(newline="")
    writer = csv.DictWriter(buffer, fieldnames=fields, delimiter=";")
    writer.writeheader()
    for updates in rows:
        writer.writerow(dict(PROFILE["equals"], IdentifiantUnique="A1",
            NomEtablissement="Concert", Municipalite="Montréal", PointDeService="Hall",
            Latitude="45.5", Longitude="-73.56", SiteInternet="https://venue.example/concert",
            PeriodeOuvertureDateDebut="01/01/2027", PeriodeOuvertureDateFin="01/01/2027",
            Courriel="never-publish@example.test") | updates)
    data = buffer.getvalue().encode()
    meta = {"success": True, "result": {"name": PROFILE["dataset"], "license_id": PROFILE["licenseId"],
        "resources": [{"id": "unused"}, {"id": PROFILE["resourceId"], "format": "CSV",
            "url": PROFILE["download"], "size": len(data),
            "last_modified": "2026-12-13T18:15:48.482851", "hash": "opaque-publisher-revision"}]}}
    return data, meta


class RegionalReviewTests(unittest.TestCase):
    def run_stage(self, rows):
        data, meta = source(rows)
        return STAGE(data, meta, PROFILE, date(2026, 12, 18), date(2027, 2, 15))

    def test_two_places_without_new_city_code_or_invented_prices(self):
        result = self.run_stage([{}, {"Municipalite": "Sutton",
            "PeriodeOuvertureDateDebut": "13/02/2027", "PeriodeOuvertureDateFin": "13/02/2027"}])
        self.assertEqual([(r["city"], r["start"], r["cost"]) for r in result["entries"]],
                         [("Montréal", "2027-01-01", "unknown"), ("Sutton", "2027-02-13", "unknown")])
        self.assertNotIn("never-publish", json.dumps(result))
        self.assertEqual(result["publisherVersion"], "2026-12-13T18:15:48.482851")

    def test_seasonal_estimated_unrelated_and_invalid_rows_are_not_daily_listings(self):
        result = self.run_stage([{"PeriodeOuvertureDateFin": "06/02/2027"},
            {"PeriodeOuvertureDatesEstimees": "Oui"}, {"ProvinceEtat": "Ontario"},
            {"Latitude": "NaN"}, {"SiteInternet": "https://127.0.0.1/"},
            {"PeriodeOuvertureDateDebut": "30/02/2027", "PeriodeOuvertureDateFin": "30/02/2027"}])
        self.assertEqual(result["entries"], [])
        self.assertEqual(result["rejected"], {"not_an_exact_occurrence": 1,
            "publisher_filters": 2, "invalid_exact_occurrence": 3})

    def test_exact_duplicates_collapse_ambiguous_same_day_is_withheld(self):
        self.assertEqual(len(self.run_stage([{}, {}])["entries"]), 1)
        result = self.run_stage([{}, {"PointDeService": "Different hall"}, {}])
        self.assertEqual(result["entries"], [])
        self.assertEqual(result["ambiguousOccurrences"], 1)

    def test_rejects_unpinned_metadata_or_truncated_export(self):
        data, meta = source([{}])
        for key, value in [("format", "XML"), ("size", len(data) + 1),
                           ("last_modified", "not-a-version"), ("url", "https://other.example/")]:
            altered = deepcopy(meta)
            altered["result"]["resources"][1][key] = value
            with self.subTest(key=key), self.assertRaises(ValueError):
                STAGE(data, altered, PROFILE, date(2027, 1, 1), date(2027, 1, 1))
