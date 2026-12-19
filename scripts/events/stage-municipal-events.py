"""Stage reviewed, keyless municipal event facts from a bounded local export."""
import argparse
import csv
from html import unescape
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
import io
import json
import math
from pathlib import Path
import re
import tempfile
from urllib.parse import parse_qs, urlsplit
from zoneinfo import ZoneInfo

from event_source_registry import MAX_BYTES, MAX_ROWS, load_registry
from event_feed_parsers import parse_ical_events, parse_xml_events


CATALOGUES = {key: row["profile"] for key, row in load_registry().items()}

CANCELLED = re.compile(r"\b(?:cancelad[oa]s?|suspendid[oa]s?|aplazad[oa]s?|anulad[oa]s?)\b", re.I)


def short(value, limit=220):
    return " ".join(value.split())[:limit] if isinstance(value, str) else ""


def obj(value):
    return value if isinstance(value, dict) else {}


def civil_day(value):
    try:
        return date.fromisoformat(value[:10]) if isinstance(value, str) and re.fullmatch(
            r"\d{4}-\d{2}-\d{2} (?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?", value) else None
    except ValueError:
        return None


CSV_FIELDS = {
    "id", "title", "description", "category", "venue", "start", "end",
    "recurrence", "excluded_days", "locality", "address", "latitude", "longitude", "url",
}
CSV_REQUIRED = CSV_FIELDS - {"description", "address"}


def mapped_csv_rows(text, profile):
    fields = profile["columns"]
    required = {"title", "start", "end", "point", "venue", "url"}
    if profile["identity"] == "column":
        required.add("id")
    if not required <= fields.keys() or len(set(fields.values())) != len(fields):
        raise ValueError("Invalid reviewed CSV field map")
    reader = csv.DictReader(io.StringIO(text, newline=""), delimiter=profile.get("delimiter", ","), strict=True)
    header = reader.fieldnames or []
    if len(set(header)) != len(header) or not set(fields.values()) <= set(header):
        raise ValueError("Municipal CSV header does not match the reviewed schema")
    rows, zone = [], ZoneInfo(profile["metadata"]["zone"])
    for count, row in enumerate(reader, 1):
        if None in row or any(value is None for value in row.values()) or count > profile.get("row_limit", MAX_ROWS):
            raise ValueError("Ragged or oversized municipal CSV")
        read = lambda key: row[fields[key]] if key in fields else ""
        status = short(read("status")).casefold()
        if status and status not in profile.get("accepted_statuses", ["confirmed", "scheduled", "published"]):
            continue
        title = unescape(read("title")) if profile.get("html_entities") else read("title")
        venue = read("venue") or read("venue_alt")
        if profile.get("html_entities"):
            venue = unescape(venue)
        if re.search(r"\b(cancelled|canceled|postponed)\b", title, re.I):
            continue
        try:
            start, end = (datetime.fromisoformat(read(name)) for name in ("start", "end"))
            if profile["input_time"] == "offset":
                if start.utcoffset() is None or end.utcoffset() is None or end < start:
                    continue
                local_start, local_end = start.astimezone(zone).date(), end.astimezone(zone).date()
            elif profile["input_time"] == "publisher-civil":
                if start.tzinfo or end.tzinfo or end < start:
                    continue
                local_start, local_end = start.date(), end.date()
            else:
                raise ValueError("Unreviewed source time policy")
            if local_start != local_end:
                continue
            lat, lng = read("point").split(",")
            link = urlsplit(read("url"))
            if profile.get("require_dated_url") and not re.fullmatch(
                    re.escape(profile["url_path_prefix"]) + local_start.strftime("%Y/%m/%d") + r"/[a-zA-Z0-9-]+/?", link.path):
                continue
            identity = read("id")
            if profile["identity"] == "nested-url-session":
                query = link.query
                for field in profile["url_id_path"]:
                    values = parse_qs(query).get(field, [])
                    if len(values) != 1:
                        raise ValueError("Ambiguous source id")
                    query = values[0]
                if not re.fullmatch(r"[0-9]{1,15}", query) or start.utcoffset() is None:
                    continue
                identity = query + ":" + start.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        except (ValueError, OverflowError):
            continue
        category = read("category")
        if profile.get("category_separator"):
            category = category.split(profile["category_separator"], 1)[0]
        rows.append({"id": identity, "title": title, "event-location": venue,
                     "dtstart": str(local_start), "dtend": str(local_end), "@type": category, "link": read("url"),
                     "location": {"latitude": lat, "longitude": lng},
                     "address": {"area": {"street-address": read("address"),
                                           "locality": read("locality") or profile["metadata"]["city"]}}})
    if not rows:
        raise ValueError("Missing usable municipal CSV rows")
    return rows


def decoded_event_rows(raw, profile):
    mapping = profile["fields"]
    kind = profile["format"]
    if kind == "ical":
        records = parse_ical_events(raw, fields=mapping)
    elif kind in ("xml", "rss"):
        records = parse_xml_events(raw, record_path=profile["record_path"], fields=mapping)
    elif kind == "json":
        def at(row, path, fallback=None):
            if not isinstance(path,list) or not path or len(path)>8 or not all(isinstance(s,str) and s for s in path):
                raise ValueError("Invalid JSON field mapping")
            for key in path:
                if not isinstance(row,dict) or key not in row:
                    return fallback
                row=row[key]
            return row
        if not {"id","title","start","end","venue","url","latitude","longitude"} <= mapping.keys():
            raise ValueError("Missing required reviewed JSON field mappings")
        payload=json.loads(raw)
        items=at(payload,profile["record_path"]) if profile.get("record_path") else payload
        cap=profile.get("row_limit",MAX_ROWS)
        if not isinstance(items,list) or not 1<=len(items)<=cap or not all(isinstance(row,dict) for row in items):
            raise ValueError("Missing or oversized reviewed JSON event list")
        records=[{name:at(row,selector) for name,selector in mapping.items()} for row in items]
    else:
        raise ValueError("Unsupported reviewed feed format")
    if len(records)>profile.get("row_limit",MAX_ROWS):
        raise ValueError("Reviewed feed contains too many records")
    def localday(value):
        if not isinstance(value,str):
            return None
        try:
            if re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
                return date.fromisoformat(value)
            stamp=datetime.fromisoformat(value)
            offset=stamp.utcoffset()
            if offset is None or abs(offset.total_seconds())>14*3600 or value.endswith("-00:00"):
                return None
            return stamp.astimezone(ZoneInfo(profile["metadata"]["zone"])).date()
        except (ValueError,OverflowError):
            return None
    mapped=[]
    for record in records:
        state=short(record.get("status")).casefold().rstrip("/").rsplit("/",1)[-1]
        if state and state not in {"scheduled","confirmed","published","unknown","eventscheduled"}:
            continue
        start,end=localday(record.get("start")),localday(record.get("end"))
        if start is None or end is None:
            continue
        if record.get("end_exclusive") is True:
            end-=timedelta(days=1)
        if start!=end:
            continue
        # Time ranges with an inverted end inside one civil day must also be rejected.
        if len(record["start"])!=10 and len(record["end"])!=10 and datetime.fromisoformat(record["end"])<datetime.fromisoformat(record["start"]):
            continue
        record_id=record.get("id")
        if type(record_id) is int:
            record_id=str(record_id)
        mapped.append({"id":record_id,"title":record.get("title"),"event-location":record.get("venue"),
                       "dtstart":start.isoformat(),"dtend":end.isoformat(),"@type":record.get("category"),
                       "link":record.get("url"),"recurrence":record.get("recurrence"),"excluded-days":record.get("excluded_days"),
                       "location":{"latitude":record.get("latitude"),"longitude":record.get("longitude")},
                       "address":{"area":{"street-address":record.get("address"),"locality":record.get("locality") or profile["metadata"]["city"]}}})
    return mapped


def parse_export(raw, profile):
    """Decode a reviewed source to the shared municipal row fields."""
    if len(raw) > MAX_BYTES:
        raise ValueError("Municipal export exceeds 8 MB")
    if profile["format"] in ("json", "xml", "rss", "ical"):
        return decoded_event_rows(raw, {**profile,"date_only":True})
    text = raw.decode("utf-8-sig")
    if profile["format"] == "jsonld":
        payload = json.loads(text)
        rows = obj(payload).get("@graph")
        if not isinstance(rows, list) or not 1 <= len(rows) <= profile.get("row_limit", MAX_ROWS) or not all(isinstance(r, dict) for r in rows):
            raise ValueError("Missing or oversized municipal @graph")
        return rows
    if profile["format"] == "mapped-csv":
        return mapped_csv_rows(text, profile)
    if profile["format"] != "csv":
        raise ValueError("Unsupported reviewed municipal export format")
    fields = profile["columns"]
    if not CSV_REQUIRED <= fields.keys() <= CSV_FIELDS or len(set(fields.values())) != len(fields):
        raise ValueError("Invalid municipal CSV field map")
    reader = csv.DictReader(io.StringIO(text, newline=""), delimiter=profile.get("delimiter", ","), strict=True)
    header = reader.fieldnames or []
    if len(set(header)) != len(header) or not set(fields.values()) <= set(header):
        raise ValueError("Municipal CSV header does not match the reviewed schema")
    rows = []
    for line in reader:
        if None in line or any(v is None for v in line.values()) or len(rows) >= profile.get("row_limit", MAX_ROWS):
            raise ValueError("Ragged or oversized municipal CSV")
        value = lambda name: line[fields[name]] if name in fields else ""
        rows.append({
            "id": value("id"), "title": value("title"), "description": value("description"),
            "@type": value("category"), "event-location": value("venue"), "dtstart": value("start"),
            "dtend": value("end"), "recurrence": value("recurrence"), "excluded-days": value("excluded_days"),
            "link": value("url"), "address": {"area": {"street-address": value("address"), "locality": value("locality")}},
            "location": {"latitude": value("latitude"), "longitude": value("longitude")},
        })
    if not rows:
        raise ValueError("Missing municipal CSV records")
    return rows


def municipal_row(raw, low, high, profile):
    if not isinstance(raw, dict):
        return None
    def event_day(value):
        if (profile.get("date_only") or profile["format"] in ("json","xml","rss","ical")) and isinstance(value, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
            return civil_day(value + " 00:00:00")
        return civil_day(value)

    start, end = event_day(raw.get("dtstart")), event_day(raw.get("dtend"))
    # Recurrence and exclusions require a separate schedule adapter. Don't
    # pretend the published period means the event is offered every day.
    if start is None or start != end or not low <= start <= high or raw.get("recurrence") or raw.get("excluded-days"):
        return None
    title, venue = short(raw.get("title")), short(raw.get("event-location"))
    address = obj(obj(raw.get("address")).get("area"))
    kind = short(raw.get("@type")).rsplit("/", 1)[-1]
    category = profile["categories"].get(kind) if profile["categories"] is not None else kind or "Event"
    if (not title or not venue or not category or CANCELLED.search(title + " " + short(raw.get("description"), 2000))
            or short(address.get("locality")).casefold() not in profile["localities"]):
        return None
    coordinates = obj(raw.get("location"))
    try:
        lat, lng = float(coordinates["latitude"]), float(coordinates["longitude"])
    except (TypeError, ValueError, KeyError):
        return None
    south, north, west, east = profile["bounds"]
    if not (math.isfinite(lat) and math.isfinite(lng) and south <= lat <= north and west <= lng <= east):
        return None
    identity = short(raw.get("id"))
    if not re.fullmatch(profile.get("id_pattern", r"[0-9]{5,14}"), identity):
        return None
    try:
        link = urlsplit(short(raw.get("link"), 750))
    except ValueError:
        return None
    schemes = {"http", "https"} if profile.get("verified_https_alias") else {"https"}
    expected_path = profile.get("url_path")
    path_ok = link.path == expected_path if expected_path else link.path.startswith(profile["url_path_prefix"])
    if link.scheme not in schemes or link.netloc != profile["url_host"] or not path_ok:
        return None
    # The city's legacy feed uses HTTP links; the same official endpoint is
    # available through HTTPS. Do not publish any third-party URLs.
    return dict(id=identity, title=title, city=profile["metadata"]["city"], venue=venue,
                **({"aliases": profile["metadata"]["aliases"]} if "aliases" in profile["metadata"] else {}),
                address=short(address.get("street-address")), date=start.isoformat(), lat=lat, lng=lng,
                category=category, publisher=profile["metadata"]["publisher"], url=link._replace(scheme="https", fragment="").geturl())


def stage(raw, checked, source_updated, profile):
    if not checked-timedelta(days=7) <= source_updated <= checked:
        raise ValueError("Municipal catalogue date is stale or inconsistent")
    rows = parse_export(raw, profile)
    buckets = defaultdict(list)
    used = set()
    for raw in rows:
        item = municipal_row(raw, checked, checked + timedelta(days=69), profile)
        if not item:
            continue
        keys = {("event", item["title"].casefold(), item["venue"].casefold(), item["date"]),
                ("id", item["id"])}
        if used & keys:
            continue
        used.update(keys)
        buckets[item["date"]].append(item)
    dates = sorted(buckets)
    if not dates:
        raise ValueError("No usable current events; leaving the previous snapshot unchanged")
    # Give sparse days a fair share, rather than truncating all future days.
    events = [buckets[day][n] for n in range(10) for day in dates if n < len(buckets[day])][:240]
    events.sort(key=lambda row: (row["date"], row["id"]))
    return {**profile["metadata"], "sourceUpdatedOn": source_updated.isoformat(), "checkedOn": checked.isoformat(), "expiresOn": (checked + timedelta(days=profile.get("days_valid", 14) - 1)).isoformat(),
            "events": events}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--catalogue", choices=CATALOGUES, default="madrid")
    parser.add_argument("--checked", required=True, type=date.fromisoformat)
    parser.add_argument("--source-updated", required=True, type=date.fromisoformat)
    args = parser.parse_args()
    with args.input.open("rb") as source:
        data = stage(source.read(MAX_BYTES + 1), args.checked, args.source_updated, CATALOGUES[args.catalogue])
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=args.output.parent, delete=False) as output:
            temporary = Path(output.name)
            output.write(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
        temporary.replace(args.output)
    finally:
        if temporary:
            temporary.unlink(missing_ok=True)
    print(f"{len(data['events'])} bounded, exact-day listings across {len({r['date'] for r in data['events']})} dates")


if __name__ == "__main__":
    main()
