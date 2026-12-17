"""Stage exact-date, multi-municipality CSV entries for human review only."""
import argparse
from collections import Counter
import csv
from datetime import date, datetime
import hashlib
import io
import json
from pathlib import Path
import re

from event_feed_parsers import MAX_BYTES, MAX_ROWS, _canonical, _text
from event_source_registry import https_url

ROW_FIELDS = {"id", "title", "city", "venue", "latitude", "longitude", "start",
              "end", "url", "address"}


def identify_resource(metadata, profile):
    result = metadata["result"]
    if (metadata.get("success") is not True or result["name"] != profile["dataset"]
            or result["license_id"] != profile["licenseId"]):
        raise ValueError("Publisher dataset or licence changed")
    matches = [r for r in result["resources"] if r.get("id") == profile["resourceId"]]
    if len(matches) != 1:
        raise ValueError("Pinned resource is missing or duplicated")
    resource = matches[0]
    version = resource.get("last_modified")
    if (resource.get("url") != profile["download"] or resource.get("format") != "CSV"
            or type(resource.get("size")) is not int or not 0 < resource["size"] <= MAX_BYTES
            or not isinstance(version, str)
            or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+(?:Z|[+-][0-9:]+)?", version)
            or not isinstance(resource.get("hash"), str) or not resource["hash"]):
        raise ValueError("Publisher CSV resource metadata, version or size changed")
    datetime.fromisoformat(version)  # Validate, but preserve the publisher's raw offset semantics.
    for key in ("metadata", "download", "catalogue", "license"):
        https_url(profile[key])
    return resource


def stage(data, metadata, profile, first_day, last_day):
    if not 0 <= (last_day - first_day).days <= 90:
        raise ValueError("A nonnegative review window of at most 91 dates is required")
    resource = identify_resource(metadata, profile)
    if len(data) != resource["size"]:
        raise ValueError("CSV bytes do not match publisher resource size")
    version = resource["last_modified"]
    fields, filters = profile["fields"], profile["equals"]
    if fields.keys() != ROW_FIELDS:
        raise ValueError("Explicit regional event field mappings are required")
    reader = csv.DictReader(io.StringIO(_text(data), newline=""),
                            delimiter=profile["delimiter"], strict=True)
    headers = reader.fieldnames or []
    if (len(set(headers)) != len(headers) or
            not set(fields.values()).union(filters) <= set(headers)):
        raise ValueError("Missing or duplicate publisher columns")
    rejected, entries, ambiguous = Counter(), {}, set()
    i = 0
    west, south, east, north = profile["bounds"]
    for i, row in enumerate(reader, start=1):
        if i > MAX_ROWS or None in row or None in row.values():
            raise ValueError("Oversized CSV or malformed row width")
        if any(row[k].strip() != v for k, v in filters.items()):
            rejected["publisher_filters"] += 1
            continue
        values = {k: row[v].strip() for k, v in fields.items()}
        try:
            start, end = [datetime.strptime(values.pop(k), profile["dateFormat"]).date()
                          for k in ("start", "end")]
            if start != end:
                rejected["not_an_exact_occurrence"] += 1
                continue
            if not first_day <= start <= last_day:
                rejected["outside_review_window"] += 1
                continue
            city = values.pop("city")
            if not city or not values["venue"] or not values["url"] or not all(
                len(v) <= 512 and not any(ord(c) < 32 for c in v)
                for v in (*values.values(), city)
            ):
                raise ValueError("Missing or invalid public venue fields")
            https_url(values["url"])
            event = _canonical(dict(values, start=start.isoformat(), end=end.isoformat()))
            if not (west <= event["longitude"] <= east and south <= event["latitude"] <= north):
                raise ValueError("Coordinates outside review bounds")
        except (TypeError, ValueError, KeyError):
            rejected["invalid_exact_occurrence"] += 1
            continue
        event["city"] = city
        event["country"], event["subdivision"] = profile["country"], profile["subdivision"]
        key = (event["id"], event["start"])
        if key in ambiguous:
            continue
        if key in entries and event != entries[key]:
            ambiguous.add(key)
            del entries[key]
        else:
            entries[key] = event
    return {"scope": "review-only; not a runtime snapshot or coverage result",
            "catalogue": profile["catalogue"], "license": profile["license"],
            "resourceId": resource["id"], "publisherVersion": version,
            "publisherHash": resource["hash"], "sha256": hashlib.sha256(data).hexdigest(),
            "rowsRead": i, "rejected": dict(rejected),
            "ambiguousOccurrences": len(ambiguous), "entries": list(entries.values())}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("input", "metadata", "profile", "output"):
        parser.add_argument(f"--{name}", required=True, type=Path)
    for name in ("from-date", "to-date"):
        parser.add_argument(f"--{name}", required=True, type=date.fromisoformat)
    args = parser.parse_args()
    with args.input.open("rb") as stream:
        data = stream.read(MAX_BYTES + 1)
    report = stage(data, json.loads(args.metadata.read_text()), json.loads(args.profile.read_text()),
                   args.from_date, args.to_date)
    with args.output.open("x", encoding="utf-8") as stream:
        json.dump(report, stream, ensure_ascii=False, indent=2)
        stream.write("\n")


if __name__ == "__main__":
    main()
