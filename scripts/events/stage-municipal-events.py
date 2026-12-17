"""Stage reviewed, keyless municipal event facts from a bounded local export."""
import argparse
from collections import defaultdict
from datetime import date, timedelta
import json
import math
from pathlib import Path
import re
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
JSONLD_CATALOGUES = {
    "madrid": {
        "metadata": MADRID_METADATA,
        "bounds": (40.30, 40.58, -3.86, -3.51),
        "localities": {"madrid"},
        "url_host": "www.madrid.es",
        "url_path": "/sites/v/index.jsp",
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


def municipal_jsonld_row(raw, low, high, profile):
    if not isinstance(raw, dict):
        return None
    start, end = civil_day(raw.get("dtstart")), civil_day(raw.get("dtend"))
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
    if not re.fullmatch(r"[0-9]{5,14}", identity):
        return None
    link = urlsplit(short(raw.get("link"), 750))
    if link.scheme not in {"http", "https"} or link.netloc != profile["url_host"] or link.path != profile["url_path"]:
        return None
    # The city's legacy feed uses HTTP links; the same official endpoint is
    # available through HTTPS. Do not publish any third-party URLs.
    return dict(id=identity, title=title, city=profile["metadata"]["city"], venue=venue,
                address=short(address.get("street-address")), date=start.isoformat(), lat=lat, lng=lng,
                category=category, publisher=profile["metadata"]["publisher"], url=link._replace(scheme="https", fragment="").geturl())


def stage(payload, checked, source_updated, profile):
    if not checked-timedelta(days=7) <= source_updated <= checked:
        raise ValueError("Municipal catalogue date is stale or inconsistent")
    rows = obj(payload).get("@graph")
    if not isinstance(rows, list) or not 1 <= len(rows) <= 8000 or not all(isinstance(r, dict) for r in rows):
        raise ValueError("Missing or oversized municipal @graph")
    buckets = defaultdict(list)
    used = set()
    for raw in rows:
        item = municipal_jsonld_row(raw, checked, checked + timedelta(days=69), profile)
        if not item:
            continue
        key = (item["title"].casefold(), item["venue"].casefold(), item["date"])
        if key in used:
            continue
        used.add(key)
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
    parser.add_argument("--catalogue", choices=JSONLD_CATALOGUES, default="madrid")
    parser.add_argument("--checked", required=True, type=date.fromisoformat)
    parser.add_argument("--source-updated", required=True, type=date.fromisoformat)
    args = parser.parse_args()
    if args.input.stat().st_size > 8_000_000:
        raise ValueError("Municipal export exceeds 8 MB")
    data = stage(json.loads(args.input.read_text(encoding="utf-8-sig")), args.checked, args.source_updated, JSONLD_CATALOGUES[args.catalogue])
    args.output.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{len(data['events'])} bounded, exact-day listings across {len({r['date'] for r in data['events']})} dates")


if __name__ == "__main__":
    main()
