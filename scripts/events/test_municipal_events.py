"""The second municipality here is synthetic; it is never a provider."""
import csv
from datetime import date
import importlib.util
from io import StringIO
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

MODULE = Path(__file__).with_name("stage-municipal-events.py")
SPEC = importlib.util.spec_from_file_location("municipal_stager", MODULE)
stager = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(stager)
NOW = date(2026, 12, 17)
UPDATED = date(2026, 12, 16)

COLUMNS = {
    "id": "reference", "title": "programme", "category": "kind", "venue": "hall",
    "start": "opens", "end": "closes", "recurrence": "repeats", "excluded_days": "blackouts",
    "locality": "municipality", "latitude": "northing", "longitude": "easting", "url": "programme_url",
}
CSV_PROFILE = {
    "format": "csv", "columns": COLUMNS, "delimiter": ";", "date_only": True,
    "metadata": {"city": "Fixture City", "country": "ZZ", "zone": "UTC",
                 "publisher": "Fixture Authority", "licence": "https://case.test/licence"},
    "bounds": (52., 52.2, 4.4, 4.7), "localities": {"fixture city"}, "url_host": "case.test",
    "url_path": "/agenda", "categories": {"Recital": "Music"}, "id_pattern": r"S-[0-9]{4}",
}


def csv_export(*overrides):
    buf = StringIO(newline="")
    writer = csv.DictWriter(buf, COLUMNS.values(), delimiter=";")
    writer.writeheader()
    default = dict(reference="S-0001", programme="Winter; recital", kind="Recital", hall="Municipal Hall",
                   opens="2026-12-19", closes="2026-12-19", repeats="", blackouts="", municipality="Fixture City",
                   northing="52.15", easting="4.6", programme_url="https://case.test/agenda?id=1")
    for row in overrides:
        writer.writerow({**default, **row})
    return buf.getvalue().encode()


def madrid_export():
    row = {"id": "50146307", "title": "La memoria es un caracol", "event-location": "Centro Cultural Casa de Vacas (Retiro)",
           "dtstart": "2026-12-17 19:00:00.0", "dtend": "2026-12-17 23:59:00.0", "excluded-days": "",
           "@type": "https://datos.madrid.es/egob/kos/actividades/ConferenciasColoquios",
           "link": "http://www.madrid.es/sites/v/index.jsp?vgnextoid=example",
           "address": {"area": {"locality": "MADRID", "street-address": "PASEO COLOMBIA 1"}},
           "location": {"latitude": 40.419, "longitude": -3.684}}
    return json.dumps({"@graph": [row]}).encode()


class MunicipalityImporterTests(unittest.TestCase):
    def test_madrid_still_uses_existing_row_contract_and_verified_https_alias(self):
        data = stager.stage(madrid_export(), NOW, UPDATED, stager.CATALOGUES["madrid"])
        self.assertEqual(data["publisher"], "Ayuntamiento de Madrid")
        self.assertEqual(data["sourceUpdatedOn"], UPDATED.isoformat())
        self.assertEqual(data["expiresOn"], "2026-12-30")
        self.assertEqual([(r["date"], r["category"]) for r in data["events"]], [("2026-12-17", "Talk")])
        self.assertTrue(data["events"][0]["url"].startswith("https://www.madrid.es/sites/"))

    def test_another_municipal_csv_reuses_the_same_normalisation(self):
        data = stager.stage(csv_export({}, {"reference": "S-0002"}, {"reference": "S-0003", "programme": "Night market"},
                           {"reference": "S-0003", "programme": "Duplicate upstream ID"},
                           {"reference": "S-0004", "repeats": "weekly"},
                           {"reference": "S-0005", "blackouts": "2026-12-19"},
                           {"reference": "S-0006", "municipality": "Wrong city"},
                           {"reference": "S-0007", "northing": "40.4"},
                           {"reference": "S-0008", "programme": "Cancelado: show"},
                           {"reference": "S-0009", "programme_url": "https://elsewhere.test/agenda"},
                           {"reference": "S-0010", "closes": "2026-12-20"},
                           {"reference": "S-0011", "programme_url": "http://case.test/agenda"},
                           {"reference": "S-0012", "programme_url": "https://[broken/agenda"}),
                           NOW, UPDATED, CSV_PROFILE)
        self.assertEqual([r["id"] for r in data["events"]], ["S-0001", "S-0003"])
        self.assertEqual(data["events"][0]["title"], "Winter; recital")
        self.assertEqual(data["events"][0]["city"], "Fixture City")
        self.assertEqual(data["events"][0]["date"], "2026-12-19")
        self.assertNotIn("fixture", stager.CATALOGUES)

    def test_stale_or_malformed_source_cannot_persist_a_new_snapshot(self):
        with self.assertRaisesRegex(ValueError, "stale"):
            stager.stage(csv_export({}), NOW, date(2026, 12, 8), CSV_PROFILE)
        with self.assertRaisesRegex(ValueError, "header"):
            stager.stage(csv_export({}).replace(b"reference;", b"renamed;"), NOW, UPDATED, CSV_PROFILE)
        with self.assertRaisesRegex(ValueError, "Ragged"):
            stager.stage(csv_export({}) + b"S-9999;incomplete\n", NOW, UPDATED, CSV_PROFILE)
        with self.assertRaisesRegex(ValueError, "8 MB"):
            stager.stage(b" " * (stager.MAX_BYTES + 1), NOW, UPDATED, CSV_PROFILE)
        with tempfile.TemporaryDirectory() as directory:
            src, dst = (Path(directory) / name for name in ("in.json", "snapshot.json"))
            src.write_bytes(b'{"@graph":[]}')
            dst.write_text("known-good")
            process = subprocess.run([sys.executable, str(MODULE), str(src), str(dst),
                                      "--checked", str(NOW), "--source-updated", str(UPDATED)],
                                     capture_output=True, check=False)
            self.assertNotEqual(process.returncode, 0)
            self.assertEqual(dst.read_text(), "known-good")


if __name__ == "__main__":
    unittest.main()
