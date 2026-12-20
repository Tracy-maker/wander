from datetime import date
import gzip
import json
from pathlib import Path
import unittest

from refresh_national_candidate import review

DAY = date(2026, 12, 18)
PROFILE = json.loads((Path(__file__).parent / "review-profiles/france-datatourisme.json").read_text())


def metadata(version="2026-12-17T11:00:17+00:00", **changes):
    return json.dumps({"id": PROFILE["datasetId"], "license": PROFILE["licence"],
                       "resources": [{"id": PROFILE["resourceId"], "format": PROFILE["format"],
                                      "last_modified": version, "url": PROFILE["download"].replace("https:", "http:")}],
                       **changes}).encode()


class NationalReviewTest(unittest.TestCase):
    def test_stale_and_unchanged_never_download(self):
        calls = []
        def stale(url, *_):
            calls.append(url)
            return metadata("2026-12-10T11:00:17+00:00")
        self.assertEqual(review(PROFILE, None, DAY, stale)[0]["status"], "stale-or-future-publisher-revision")
        self.assertEqual(calls, [PROFILE["metadata"]])
        baseline = {"resourceId": PROFILE["resourceId"], "publisherVersion": "2026-12-17T11:00:17+00:00"}
        self.assertEqual(review(PROFILE, baseline, DAY, lambda *_: metadata())[0]["status"], "unchanged")

    def test_changed_licence_is_rejected(self):
        with self.assertRaises(ValueError):
            review(PROFILE, None, DAY, lambda *_: metadata(license="restricted"))

    def test_fresh_single_export_stages_many_municipalities_with_existing_parser(self):
        rows = []
        for i in range(24):
            city = f"Commune {i}"
            rows.append({"@id": f"https://data.datatourisme.fr/42/00000000-0000-0000-0000-{i:012d}", "@type":["Concert"],
                         "schema:startDate": "2026-12-19", "schema:endDate": "2026-12-19", "lastUpdate": "2026-12-17",
                         "takesPlaceAt": {"startDate": "2026-12-19", "endDate": "2026-12-19"}, "rdfs:label": "Concert",
                         "isLocatedAt": {"schema:address": {"hasAddressCity": {"@id": f"kb:{33000+i}", "rdfs:label":city},
                                                  "schema:addressLocality": city, "schema:streetAddress": "Town hall"},
                                         "schema:geo": {"schema:latitude": "45", "schema:longitude": "3"}},
                         "hasBeenCreatedBy": {"schema:legalName": "Tourist office", "foaf:homepage": "https://example.org/"}})
        payload = gzip.compress(json.dumps({"@graph":rows}).encode())
        calls = []
        def fetch(url,*_):
            calls.append(url)
            return metadata() if len(calls)==1 else payload
        report, snapshot = review(PROFILE, None, DAY, fetch)
        self.assertEqual(calls, [PROFILE["metadata"],PROFILE["download"]])
        self.assertEqual(report["municipalities"],24)
        self.assertFalse(report["published"])
        self.assertEqual(snapshot["expiresOn"], "2027-01-17")
