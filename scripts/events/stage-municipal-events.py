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

MADRID_METADATA = {
    "country": "ES", "zone": "Europe/Madrid", "city": "Madrid",
    "dataset": "https://datos.madrid.es/dataset/300107-0-agenda-actividades-eventos",
    "licence": "https://datos.madrid.es/pages/condiciones-generales-ayuntamiento-de-madrid",
    "publisher": "Ayuntamiento de Madrid",
}
CATEGORIES = {
    "Conciertos": "Music", "Teatro": "Theatre", "Exposiciones": "Exhibition",
    "ConferenciasColoquios": "Talk", "ActividadesInfantilesJuveniles": "Family",
    "Cine": "Film", "DanzaBaile": "Dance", "CircoMagia": "Show",
    "Fiestas": "Festival", "ItinerariosOtrasActividadesAmbientales": "Tour",
    "RecitalesPresentacionesActosLiterarios": "Literature",
}
MAX_BYTES, MAX_ROWS = 8_000_000, 8000
CATALOGUES = {
    "madrid": {
        "format": "jsonld",
        "metadata": MADRID_METADATA,
        "bounds": (40.30, 40.58, -3.86, -3.51),
        "localities": {"madrid"},
        "url_host": "www.madrid.es",
        "url_path": "/sites/v/index.jsp",
        "verified_https_alias": True,
        "categories": CATEGORIES,
    },
}
CATALOGUES["brisbane"] = {
    "format": "council-csv", "date_only": True,
    "metadata": {"city": "Brisbane", "country": "AU", "zone": "Australia/Brisbane",
                 "publisher": "Brisbane City Council",
                 "dataset": "https://data.brisbane.qld.gov.au/explore/dataset/brisbane-city-council-events/",
                 "licence": "https://creativecommons.org/licenses/by/4.0/"},
    "bounds": (-27.66, -27.24, 152.80, 153.24), "localities": {"brisbane"},
    "url_host": "www.brisbane.qld.gov.au", "url_path": "/trumba", "categories": None,
    "id_pattern": r"[0-9]{1,15}:[0-9TZ:.-]{24}", "days_valid": 3,
}

CATALOGUES["nyc-parks"] = {
    "format": "parks-csv", "date_only": True, "verified_https_alias": True,
    "metadata": {"city": "New York", "country": "US", "zone": "America/New_York",
                 "publisher": "NYC Department of Parks & Recreation",
                 "dataset": "https://data.cityofnewyork.us/d/w3wp-dpdi",
                 "licence": "https://www.nyc.gov/opendata/get-started/FAQs",
                 "aliases": ["New York City", "NYC"]},
    "bounds": (40.47, 40.93, -74.27, -73.69), "localities": {"new york"},
    "url_host": "www.nycgovparks.org", "url_path_prefix": "/events/", "categories": None,
    "days_valid": 4,
}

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


def council_rows(text, profile):
    columns = {"subject", "web_link", "start_datetime", "end_datetime", "venue", "venueaddress",
               "primaryeventtype", "geolocation", "status"}
    reader = csv.DictReader(io.StringIO(text, newline=""), delimiter=";", strict=True)
    header = reader.fieldnames or []
    if len(set(header)) != len(header) or not columns <= set(header):
        raise ValueError("Municipal CSV header does not match the reviewed schema")
    rows, zone = [], ZoneInfo(profile["metadata"]["zone"])
    for count, line in enumerate(reader, 1):
        if None in line or any(v is None for v in line.values()) or count > MAX_ROWS:
            raise ValueError("Ragged or oversized municipal CSV")
        status = short(line.get("status")).casefold()
        if status and status not in {"scheduled", "published", "confirmed", "available", "active"}:
            continue
        try:
            start, end = (datetime.fromisoformat(line[key]) for key in ("start_datetime", "end_datetime"))
            if not start.tzinfo or not end.tzinfo or end < start:
                continue
            local_start, local_end = start.astimezone(zone).date(), end.astimezone(zone).date()
            if local_start != local_end:
                continue  # No inferred sessions for multi-day programmes.
            lat, lng = line["geolocation"].split(",")
            link = urlsplit(line["web_link"])
            trumba = parse_qs(link.query).get("trumbaEmbed", [None])
            ids = parse_qs(trumba[0]).get("eventid", []) if len(trumba) == 1 and trumba[0] else []
            if len(ids) != 1 or not re.fullmatch(r"[0-9]{1,15}", ids[0]):
                continue
        except (ValueError, OverflowError):
            continue
        identity = ids[0] + ":" + start.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        rows.append({"id": identity, "title": line["subject"], "event-location": line["venue"],
                     "dtstart": str(local_start), "dtend": str(local_end), "@type": line["primaryeventtype"],
                     "link": line["web_link"], "location": {"latitude": lat, "longitude": lng},
                     "address": {"area": {"street-address": line["venueaddress"], "locality": "Brisbane"}}})
    if not rows:
        raise ValueError("Missing usable municipal CSV rows")
    return rows


def parks_rows(text, profile):
    required = {"title", "guid", "link", "parknames", "location", "starttime", "endtime", "categories", "coordinates"}
    reader = csv.DictReader(io.StringIO(text, newline=""), strict=True)
    header = reader.fieldnames or []
    if len(set(header)) != len(header) or not required <= set(header):
        raise ValueError("Parks CSV header does not match the reviewed schema")
    rows = []
    for count, line in enumerate(reader, 1):
        if None in line or any(v is None for v in line.values()) or count > MAX_ROWS:
            raise ValueError("Ragged or oversized parks CSV")
        try:
            start, end = (datetime.fromisoformat(line[key]) for key in ("starttime", "endtime"))
            if start.tzinfo or end.tzinfo or end < start or start.date() != end.date():
                continue  # The export specifies floating timestamps in NYC local time.
            lat, lng = line["coordinates"].split(",")
            path = urlsplit(line["link"]).path
            if not re.fullmatch(r"/events/" + start.strftime("%Y/%m/%d") + r"/[a-zA-Z0-9-]+/?", path):
                continue
        except (ValueError, OverflowError):
            continue
        title = unescape(line["title"])
        if re.search(r"\b(cancelled|canceled|postponed)\b", title, re.I):
            continue
        rows.append({"id": line["guid"], "title": title,
                     "event-location": unescape(line["location"] or line["parknames"]),
                     "dtstart": str(start.date()), "dtend": str(end.date()),
                     "@type": line["categories"].split("|", 1)[0], "link": line["link"],
                     "location": {"latitude": lat, "longitude": lng},
                     "address": {"area": {"locality": "New York"}}})
    if not rows:
        raise ValueError("Missing usable parks CSV rows")
    return rows


def parse_export(raw, profile):
    """Decode a reviewed source to the shared municipal row fields."""
    if len(raw) > MAX_BYTES:
        raise ValueError("Municipal export exceeds 8 MB")
    text = raw.decode("utf-8-sig")
    if profile["format"] == "jsonld":
        payload = json.loads(text)
        rows = obj(payload).get("@graph")
        if not isinstance(rows, list) or not 1 <= len(rows) <= MAX_ROWS or not all(isinstance(r, dict) for r in rows):
            raise ValueError("Missing or oversized municipal @graph")
        return rows
    if profile["format"] == "council-csv":
        return council_rows(text, profile)
    if profile["format"] == "parks-csv":
        return parks_rows(text, profile)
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
        if None in line or any(v is None for v in line.values()) or len(rows) >= MAX_ROWS:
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
        if profile.get("date_only") and isinstance(value, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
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
