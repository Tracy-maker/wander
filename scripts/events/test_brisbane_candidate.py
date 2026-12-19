import csv
from datetime import date
from io import StringIO
import json
import unittest

from refresh_municipal_candidate import build_candidate


def fixture(count=3, data_processed="2026-12-16T18:03:06+00:00", license="CC BY 4.0"):
    return json.dumps({"dataset_id": "brisbane-city-council-events", "metas": {"default": {
        "records_count": count, "data_processed": data_processed, "license": license,
        "publisher": "Brisbane City Council", "license_url": "https://creativecommons.org/licenses/by/4.0/",
    }}}).encode()


def events():
    stream = StringIO(newline="")
    values = ["Test Future Concert", "https://www.brisbane.qld.gov.au/trumba?trumbaEmbed=eventid%3D123456", "2026-12-18T00:00:00+00:00",
              "2026-12-18T01:00:00+00:00", "Brisbane City Hall", "King George Square", "Music", "-27.4698, 153.0251", ""]
    writer = csv.writer(stream, delimiter=";")
    writer.writerow("subject web_link start_datetime end_datetime venue venueaddress primaryeventtype geolocation status".split())
    writer.writerow(values)
    writer.writerow(["Booked out concert", *values[1:-1], "Booked out"])
    writer.writerow([*values[:3], "2026-12-19T01:00:00+00:00", *values[4:]])
    return stream.getvalue().encode()


class BrisbaneCandidateTests(unittest.TestCase):
    def test_new_and_unchanged_council_publication(self):
        review_day = date(2026, 12, 17)
        current = {"sourceUpdatedOn": "2026-12-16", "events": []}
        staged, result = build_candidate("brisbane", fixture(), events(), current, review_day)
        self.assertEqual(staged["sourceUpdatedOn"], "2026-12-17")  # UTC+10, Brisbane civil day
        self.assertEqual(staged["expiresOn"], "2026-12-19")
        self.assertEqual(result["status"], "manual-review-required")
        self.assertEqual([r["title"] for r in staged["events"]], ["Test Future Concert"])
        staged_again, rerun = build_candidate("brisbane", fixture(), None, staged, review_day)
        self.assertIsNone(staged_again)
        self.assertEqual(rerun["status"], "unchanged-source-date")

    def test_wrong_provenance_or_partial_export_rejected(self):
        review_day = date(2026, 12, 17)
        current = {"sourceUpdatedOn": "2026-12-16", "events": []}
        with self.assertRaisesRegex(ValueError, "provenance"):
            build_candidate("brisbane", fixture(license="All Rights Reserved"), events(), current, review_day)
        with self.assertRaisesRegex(ValueError, "row count"):
            build_candidate("brisbane", fixture(count=10), events(), current, review_day)
        with self.assertRaisesRegex(ValueError, "older"):
            build_candidate("brisbane", fixture(data_processed="2026-12-14T18:00:00+00:00"), events(), current, review_day)


if __name__ == "__main__":
    unittest.main()
