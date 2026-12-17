"""Discover a reviewed event export and stage one candidate; never edit a live snapshot."""
import argparse
import csv
import io
from datetime import date, datetime, timezone
from hashlib import sha256
from html.parser import HTMLParser
import importlib.util
import json
from pathlib import Path
import re
import tempfile
import unicodedata
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("municipal_stager", Path(__file__).with_name("stage-municipal-events.py"))
STAGER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(STAGER)

# A row is added only after manual publisher, reuse and permanent public/no-key
# resource review. Neither event requests nor untrusted exports select the URLs.
SOURCES = {
    "nyc-parks": {
        "metadata_url": "https://data.cityofnewyork.us/api/views/w3wp-dpdi.json",
        "export_url": "https://data.cityofnewyork.us/resource/w3wp-dpdi.csv?$limit=8001",
        "snapshot": "nyc-parks-events.json",
        "metadata_type": "nyc-parks-public-catalogue",
        "metadata_content_type": "application/json",
        "export_content_type": "text/csv",
    },
    "brisbane": {
        "metadata_url": "https://data.brisbane.qld.gov.au/api/explore/v2.1/catalog/datasets/brisbane-city-council-events",
        "export_url": "https://data.brisbane.qld.gov.au/api/explore/v2.1/catalog/datasets/brisbane-city-council-events/exports/csv",
        "snapshot": "brisbane-council-events.json",
        "metadata_type": "brisbane-public-catalogue",
        "zone": "Australia/Brisbane",
        "metadata_content_type": "application/json",
        "export_content_type": "text/csv",
    },
    "madrid": {
        "metadata_url": "https://datos.madrid.es/dataset/300107-0-agenda-actividades-eventos",
        "export_url": "https://datos.madrid.es/dataset/300107-0-agenda-actividades-eventos/resource/300107-5-agenda-actividades-eventos-json/download/300107-5-agenda-actividades-eventos-json",
        "snapshot": "madrid-municipal-events.json",
        "metadata_type": "spanish-publication-table",
        "zone": "Europe/Madrid",
    },
}
MONTH = dict(zip("enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(), range(1, 13)))
METADATA_BYTES = 1_000_000


class PublicationTable(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.cell = None
        self.cells = []

    def handle_starttag(self, tag, attrs):
        if tag in ("th", "td"):
            self.cell = []

    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(data)

    def handle_endtag(self, tag):
        if tag in ("th", "td") and self.cell is not None:
            self.cells.append(" ".join("".join(self.cell).split()))
            self.cell = None


def brisbane_catalogue(raw):
    data = json.loads(raw)
    source = data.get("metas", {}).get("default", {})
    if (data.get("dataset_id") != "brisbane-city-council-events" or source.get("publisher") != "Brisbane City Council"
            or source.get("license") != "CC BY 4.0" or source.get("license_url") != "https://creativecommons.org/licenses/by/4.0/"):
        raise ValueError("Brisbane catalogue provenance or reuse terms changed")
    size = source.get("records_count")
    if type(size) is not int or not 1 <= size <= STAGER.MAX_ROWS:
        raise ValueError("Invalid Brisbane catalogue row count")
    timestamp = datetime.fromisoformat(source["data_processed"])
    if timestamp.utcoffset() is None:
        raise ValueError("Brisbane publication timestamp lacks timezone")
    return timestamp.astimezone(ZoneInfo("Australia/Brisbane")).date(), size


def published_date(html, metadata_type):
    if metadata_type == "nyc-parks-public-catalogue":
        catalogue = json.loads(html)
        timestamp = catalogue.get("rowsUpdatedAt")
        if (catalogue.get("id") != "w3wp-dpdi" or catalogue.get("attribution") != "Department of Parks and Recreation (DPR)"
                or catalogue.get("publicationStage") != "published" or type(timestamp) is not int):
            raise ValueError("NYC Parks source provenance changed")
        return datetime.fromtimestamp(timestamp, timezone.utc).astimezone(ZoneInfo("America/New_York")).date()
    if metadata_type == "brisbane-public-catalogue":
        return brisbane_catalogue(html)[0]
    if metadata_type != "spanish-publication-table":
        raise ValueError("No reviewed metadata parser for this publisher")
    table = PublicationTable()
    table.feed(html.decode("utf-8"))
    table.close()
    labels = [i for i, s in enumerate(table.cells) if unicodedata.normalize("NFC", s).casefold() == "fecha de actualización"]
    if len(labels) != 1 or labels[0] + 1 >= len(table.cells):
        raise ValueError("Expected exactly one publisher update-date field")
    value = table.cells[labels[0] + 1]
    match = re.fullmatch(r"([0-9]{1,2}) de ([a-z]+) de ([0-9]{4})", value.casefold())
    if not match or match[2] not in MONTH:
        raise ValueError("Unrecognised publisher update date")
    return date(int(match[3]), MONTH[match[2]], int(match[1]))


class RejectRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def bounded_read(stream, limit):
    payload = stream.read(limit + 1)
    if not payload or len(payload) > limit:
        raise ValueError("Empty or oversized publisher export")
    return payload


def fetch_url(url, limit, content_type):
    request = Request(url, headers={"Accept": content_type, "User-Agent": "WanderWhiz-offline-event-review/1"})
    with build_opener(RejectRedirect()).open(request, timeout=15) as response:
        if response.headers.get_content_type() != content_type:
            raise ValueError("Unexpected publisher content type")
        return bounded_read(response, limit)


def source_update(source, metadata, current, checked):
    updated = published_date(metadata, source["metadata_type"])
    prior = date.fromisoformat(current["sourceUpdatedOn"])
    if updated < prior:
        raise ValueError("Publisher date is older than the accepted snapshot")
    if (checked - updated).days not in range(8):
        raise ValueError("Municipal catalogue date is stale or inconsistent")
    return updated, prior


def build_candidate(source_id, metadata, export, current, checked):
    source = SOURCES[source_id]
    updated, prior = source_update(source, metadata, current, checked)
    # Do not refresh review expiry or request a second payload for the same publication.
    if updated == prior:
        return None, {"status": "unchanged-source-date", "sourceUpdatedOn": str(updated)}
    if source_id == "brisbane":
        _, expected = brisbane_catalogue(metadata)
        with io.StringIO(export.decode("utf-8-sig"), newline="") as stream:
            found = sum(1 for _ in csv.reader(stream, delimiter=";", strict=True)) - 1
        if found != expected:
            raise ValueError("Brisbane CSV row count does not match catalogue; no partial import")
    staged = STAGER.stage(export, checked, updated, STAGER.CATALOGUES[source_id])
    end = staged["events"][-1]["date"]
    old_ids = {(row["id"], row["date"]) for row in current["events"] if str(checked) <= row["date"] <= end}
    new_ids = {(row["id"], row["date"]) for row in staged["events"]}
    alert = bool(len(old_ids) >= 10 and len(old_ids & new_ids) / len(old_ids) < .5)
    return staged, {
        "status": "manual-review-required", "sourceUpdatedOn": str(updated), "exportSha256": sha256(export).hexdigest(),
        "newOrChangedDateRows": len(new_ids - old_ids), "overlapRowsRemoved": len(old_ids - new_ids),
        "checkLargeDrop": alert,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalogue", choices=SOURCES, default="madrid")
    parser.add_argument("--list", action="store_true", help="Print reviewed acquisition profiles, without making requests")
    parser.add_argument("--metadata-html", type=Path)
    parser.add_argument("--export", type=Path)
    parser.add_argument("--fetch-public", action="store_true", help="Read only the two allowlisted no-key public URLs")
    parser.add_argument("--checked", type=date.fromisoformat)
    parser.add_argument("--output-dir", type=Path, help="New directory, outside checked-in snapshot data")
    args = parser.parse_args()
    if args.list:
        print(json.dumps(SOURCES, indent=2))
        return
    if not args.output_dir or (not args.fetch_public and not args.checked):
        parser.error("--output-dir is required; saved inputs also require --checked")
    dest = args.output_dir.resolve()
    data_dir = ROOT / "server/events/data"
    if dest == data_dir or data_dir in dest.parents or dest.exists() or not dest.parent.is_dir():
        parser.error("--output-dir must be new, outside checked-in data, with an existing parent")
    source = SOURCES[args.catalogue]
    checked = args.checked or datetime.now(ZoneInfo(source["zone"])).date()
    current = json.loads((data_dir / source["snapshot"]).read_text(encoding="utf-8"))
    if args.fetch_public:
        if args.metadata_html or args.export:
            parser.error("Choose public fetch or two saved inputs, not both")
        metadata = fetch_url(source["metadata_url"], METADATA_BYTES, source.get("metadata_content_type", "text/html"))
        updated, prior = source_update(source, metadata, current, checked)
        export = fetch_url(source["export_url"], STAGER.MAX_BYTES, source.get("export_content_type", "application/json")) if updated != prior else None
    else:
        if not (args.metadata_html and args.export):
            parser.error("Supply two saved inputs for offline validation, or opt in to --fetch-public")
        with args.metadata_html.open("rb") as file:
            metadata = bounded_read(file, METADATA_BYTES)
        with args.export.open("rb") as file:
            export = bounded_read(file, STAGER.MAX_BYTES)
    staged, report = build_candidate(args.catalogue, metadata, export, current, checked)
    report.update(checkedOn=str(checked), source=source["metadata_url"], export=source["export_url"],
                  downloadedExport=args.fetch_public and export is not None, published=False)
    with tempfile.TemporaryDirectory(dir=dest.parent, prefix=".event-review-") as scratch:
        candidate = Path(scratch) / "candidate"
        candidate.mkdir()
        (candidate / "review.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        if staged is not None:
            (candidate / source["snapshot"]).write_text(json.dumps(staged, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        candidate.rename(dest)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
