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

from event_source_registry import load_registry

SOURCES = load_registry()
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


def nested(data, path):
    if not isinstance(path, list) or not path or len(path) > 8:
        raise ValueError("Invalid publication field path")
    for key in path:
        if not isinstance(key, str) or not isinstance(data, dict) or key not in data:
            raise ValueError("Required publication field missing")
        data = data[key]
    return data


def publication(raw, rule, zone):
    if rule["format"] == "json-path":
        data = json.loads(raw)
        if any(nested(data, check["path"]) != check["equals"] for check in rule["asserted_values"]):
            raise ValueError("Publication provenance or reuse terms changed")
        value = nested(data, rule["timestamp"])
        if rule["timestamp_format"] == "epoch-seconds" and type(value) is int:
            stamp = datetime.fromtimestamp(value, timezone.utc)
        elif rule["timestamp_format"] == "iso-offset" and isinstance(value, str):
            stamp = datetime.fromisoformat(value)
        else:
            raise ValueError("Unrecognised publication timestamp")
        if stamp.utcoffset() is None:
            raise ValueError("Publication timestamp lacks timezone")
        expected = nested(data, rule["expected_count"]) if "expected_count" in rule else None
        if "expected_count" in rule and (type(expected) is not int or not 1 <= expected <= STAGER.MAX_ROWS):
            raise ValueError("Invalid publisher catalogue row count")
        return stamp.astimezone(ZoneInfo(zone)).date(), stamp.astimezone(timezone.utc).isoformat(), expected
    if rule["format"] != "labeled-spanish-date":
        raise ValueError("Unreviewed publication schema")
    table = PublicationTable()
    table.feed(raw.decode("utf-8"))
    table.close()
    labels = [i for i, s in enumerate(table.cells) if unicodedata.normalize("NFC", s).casefold() == rule["label"]]
    if len(labels) != 1 or labels[0] + 1 >= len(table.cells):
        raise ValueError("Expected exactly one publisher update-date field")
    value = table.cells[labels[0] + 1]
    match = re.fullmatch(r"([0-9]{1,2}) de ([a-z]+) de ([0-9]{4})", value.casefold())
    if not match or match[2] not in MONTH:
        raise ValueError("Unrecognised publisher update date")
    published = date(int(match[3]), MONTH[match[2]], int(match[1]))
    return published, None, None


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
    updated, version, expected = publication(metadata, source["publication"], source["profile"]["metadata"]["zone"])
    prior = date.fromisoformat(current["sourceUpdatedOn"])
    if updated < prior:
        raise ValueError("Publisher date is older than the accepted snapshot")
    if (checked - updated).days not in range(8):
        raise ValueError("Municipal catalogue date is stale or inconsistent")
    previous = current.get("sourceVersion")
    if updated == prior and previous and version and version < previous:
        raise ValueError("Publisher revision is older than the accepted snapshot")
    changed = updated > prior or (updated == prior and bool(previous and version and version > previous))
    return updated, version, expected, changed


def build_candidate(source_id, metadata, export, current, checked, *, registry=None):
    source = (SOURCES if registry is None else registry)[source_id]
    updated, version, expected, changed = source_update(source, metadata, current, checked)
    if not changed:
        return None, {"status": "unchanged-source-date", "sourceUpdatedOn": str(updated)}
    limits, profile = source["limits"], source["profile"]
    if not isinstance(export, bytes) or not 0 < len(export) <= limits["max_export_bytes"]:
        raise ValueError("Registered export is missing or exceeds its budget")
    if expected is not None:
        with io.StringIO(export.decode("utf-8-sig"), newline="") as stream:
            found = sum(1 for _ in csv.reader(stream, delimiter=profile["delimiter"], strict=True)) - 1
        if found != expected:
            raise ValueError("CSV row count does not match catalogue; no partial import")
    staged = STAGER.stage(export, checked, updated, {**profile, "row_limit": limits["max_rows"]})
    if version:
        staged["sourceVersion"] = version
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
    parser.add_argument("--list-ids", action="store_true", help="Print reviewed identifiers one per line without making requests")
    parser.add_argument("--list", action="store_true", help="Print reviewed acquisition profiles, without making requests")
    parser.add_argument("--metadata-html", type=Path)
    parser.add_argument("--export", type=Path)
    parser.add_argument("--fetch-public", action="store_true", help="Read only the two allowlisted no-key public URLs")
    parser.add_argument("--checked", type=date.fromisoformat)
    parser.add_argument("--output-dir", type=Path, help="New directory, outside checked-in snapshot data")
    args = parser.parse_args()
    if args.list_ids:
        print("\n".join(SOURCES))
        return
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
    network, limits = source["network"], source["limits"]
    checked = args.checked or datetime.now(ZoneInfo(source["profile"]["metadata"]["zone"])).date()
    accepted = data_dir / network["snapshot"]
    current = json.loads(accepted.read_text(encoding="utf-8")) if accepted.is_file() else {"sourceUpdatedOn": "1900-01-01", "events":[]}
    if args.fetch_public:
        if args.metadata_html or args.export:
            parser.error("Choose public fetch or two saved inputs, not both")
        metadata = fetch_url(network["metadata_url"], METADATA_BYTES, network.get("metadata_content_type", "text/html"))
        _, _, _, changed = source_update(source, metadata, current, checked)
        export = fetch_url(network["export_url"], limits["max_export_bytes"], network.get("export_content_type", "application/json")) if changed else None
    else:
        if not (args.metadata_html and args.export):
            parser.error("Supply two saved inputs for offline validation, or opt in to --fetch-public")
        with args.metadata_html.open("rb") as file:
            metadata = bounded_read(file, METADATA_BYTES)
        with args.export.open("rb") as file:
            export = bounded_read(file, limits["max_export_bytes"])
    staged, report = build_candidate(args.catalogue, metadata, export, current, checked)
    report.update(checkedOn=str(checked), source=network["metadata_url"], export=network["export_url"],
                  downloadedExport=args.fetch_public and export is not None, published=False)
    with tempfile.TemporaryDirectory(dir=dest.parent, prefix=".event-review-") as scratch:
        candidate = Path(scratch) / "candidate"
        candidate.mkdir()
        (candidate / "review.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        if staged is not None:
            (candidate / network["snapshot"]).write_text(json.dumps(staged, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        candidate.rename(dest)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
