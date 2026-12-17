"""Stage reviewed, keyless municipal event facts from a bounded local export."""
import argparse
import csv
from collections import defaultdict
from datetime import date, timedelta
import io
import json
import math
from pathlib import Path
import re
import tempfile
from urllib.parse import urlsplit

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
    category = profile["categories"].get(short(raw.get("@type")).rsplit("/", 1)[-1])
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
    if link.scheme not in schemes or link.netloc != profile["url_host"] or link.path != profile["url_path"]:
        return None
    # The city's legacy feed uses HTTP links; the same official endpoint is
    # available through HTTPS. Do not publish any third-party URLs.
    return dict(id=identity, title=title, city=profile["metadata"]["city"], venue=venue,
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
    return {**profile["metadata"], "sourceUpdatedOn": source_updated.isoformat(), "checkedOn": checked.isoformat(), "expiresOn": (checked + timedelta(days=13)).isoformat(),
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
