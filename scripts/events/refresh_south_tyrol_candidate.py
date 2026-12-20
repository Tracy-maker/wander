"""Stage bounded Open Data Hub session candidates for human review, never publication."""
import argparse
from datetime import date, timedelta
from hashlib import sha256
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory
from urllib.parse import urlencode

from refresh_municipal_candidate import fetch_url

ENDPOINT = "https://tourism.api.opendatahub.com/v1/Event"
SNAPSHOT = Path(__file__).resolve().parents[2] / "server/events/data/south-tyrol-events.json"
FIELDS = "Id,Shortname,EventDate,LicenseInfo,LastChange,Active,OdhActive,Latitude,Longitude,LocationInfo"
ROW_LIMIT = 10
# One small response per discovery window, not a tour of city-specific endpoints.
WINDOWS = ((0, 10), (11, 24))
MAX_BYTES = 1_000_000
EVENT_ID = re.compile(r"[A-F0-9]{32}")
STAMP = re.compile(r"([0-9]{4}-[0-9]{2}-[0-9]{2})T00:00:00")
MUNICIPALITY = re.compile(r"[A-F0-9]{32}")


def query(**filters):
    return ENDPOINT + "?" + urlencode({"source": "lts", "fields": FIELDS, "removenullvalues": "true", **filters})


def candidates(payload, first, last):
    data = json.loads(payload)
    rows = data["Items"]
    if not isinstance(rows, list) or len(rows) > ROW_LIMIT or type(data["TotalResults"]) is not int or data["TotalResults"] < len(rows):
        raise ValueError("Unexpected Open Data Hub response")
    result = {}
    for row in rows:
        licence = row["LicenseInfo"]
        rid, lat, lng = row["Id"], row.get("Latitude"), row.get("Longitude")
        if (row.get("Active") is not True or row.get("OdhActive") is not True
                or licence.get("License") != "CC0" or licence.get("ClosedData") is not False
                or not EVENT_ID.fullmatch(rid) or type(lat) not in (int, float) or type(lng) not in (int, float)
                or not 46.1 <= lat <= 47.2 or not 10.3 <= lng <= 12.6):
            continue
        label = (row.get("Shortname") or "").strip()
        municipality = (((row.get("LocationInfo") or {}).get("MunicipalityInfo") or {}).get("Id") or "")
        revision = row.get("LastChange", "")
        if not label or len(label) > 350 or not municipality or not MUNICIPALITY.fullmatch(municipality) or not revision:
            continue
        try:
            if date.fromisoformat(revision[:10]) > first:
                continue
        except ValueError:
            continue
        for occurrence in row.get("EventDate") or []:
            start = occurrence.get("From") or ""
            match = STAMP.fullmatch(start)
            if (not match or start != occurrence.get("To") or occurrence.get("Cancelled") != "0"
                    or occurrence.get("Active") is False or occurrence.get("IsCancelled") is True):
                continue
            day = date.fromisoformat(match[1])
            if first <= day <= last:
                key = (rid, str(day))
                result[key] = {"id": rid, "date": str(day), "title": label, "lat": round(lat, 6), "lng": round(lng, 6),
                               "municipalityId": municipality, "sourceUpdatedAt": revision, "source": ENDPOINT + "/" + rid}
    return result, data["TotalResults"]


def review(checked, witnesses, fetcher=fetch_url):
    # Validate previous published IDs in a separate request so rotation cannot hide cancellations.
    watched = {(item["id"], item["date"]): item for item in witnesses if
               checked <= date.fromisoformat(item["date"]) <= checked + timedelta(days=59)}
    ids = sorted({rid for rid, _ in watched})
    if len(ids) > ROW_LIMIT or not all(EVENT_ID.fullmatch(rid) for rid in ids):
        raise ValueError("Invalid approved witness inventory")
    evidence = {}
    urls = []
    if ids:
        url = query(idlist=",".join(ids), pagesize=len(ids))
        current, _ = candidates(fetcher(url, MAX_BYTES, "application/json"), checked, checked+timedelta(days=59))
        for (rid, day), accepted in sorted(watched.items()):
            published = current.get((rid, day))
            matches = (published and published["lat"] == accepted["lat"] and published["lng"] == accepted["lng"]
                       and published["sourceUpdatedAt"][:10] == accepted["updatedOn"])
            evidence[f"{rid}:{day}"] = "publisher-session-matches" if matches else "review-missing-or-changed"
        urls.append(url)
    items = {}
    windows = []
    for a, b in WINDOWS:
        start, end = checked+timedelta(days=a), checked+timedelta(days=b)
        url = query(begindate=str(start), enddate=str(end), pagesize=ROW_LIMIT, sort="asc", active="true", odhactive="true")
        raw = fetcher(url, MAX_BYTES, "application/json")
        # Validate freshness against actual run date, not the later search window.
        proposed, advertised = candidates(raw, checked, end)
        items.update({key: item for key, item in proposed.items() if item["date"] >= str(start)})
        windows.append({"from": str(start), "to": str(end), "publisherMatches": advertised,
                        "reviewedPageSize": ROW_LIMIT, "responseSHA256": sha256(raw).hexdigest()})
        urls.append(url)
    return {"status": "manual-review-required", "published": False, "checkedOn": str(checked),
            "publisher": "South Tyrol Open Data Hub / LTS (CC0 only)", "sources": urls, "windows": windows,
            "previousSessions": evidence, "candidates": [item for _, item in sorted(items.items())]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--from-date", type=date.fromisoformat, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    args = parser.parse_args()
    output = args.output_dir.resolve()
    runtime = Path(__file__).resolve().parents[2] / "server/events/data"
    if output == runtime or runtime in output.parents or output.exists() or not output.parent.is_dir():
        parser.error("Use a new review directory outside the runtime snapshot folder")
    snapshot = json.loads(SNAPSHOT.read_text(encoding="utf-8"))
    if snapshot["country"] != "IT" or snapshot["zone"] != "Europe/Rome":
        raise ValueError("Unexpected South Tyrol snapshot provenance")
    result = review(args.from_date, snapshot["events"])
    with TemporaryDirectory(dir=output.parent, prefix=".south-tyrol-review-") as scratch:
        candidate = Path(scratch) / "review"
        candidate.mkdir()
        (candidate / "review.json").write_text(json.dumps(result, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
        candidate.rename(output)
    print(json.dumps({k: v for k, v in result.items() if k not in {"candidates", "sources"}}))


if __name__ == "__main__":
    main()
