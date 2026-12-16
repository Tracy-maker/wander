#!/usr/bin/env python3
"""Offline, bounded evidence for a directed GTFS scheduled segment; not routing."""
import argparse
from collections import Counter, defaultdict
import csv
from datetime import date
from hashlib import sha256
from io import TextIOWrapper
import json
from pathlib import Path
from zipfile import ZipFile

MAX_ZIP = 33_000_000
MAX_UNCOMPRESSED = 250_000_000
FILES = {"agency.txt", "routes.txt", "trips.txt", "stops.txt", "stop_times.txt"}
WEEKDAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")


def inspect(archive, dates, origin_name, destination_name, allowed_types=()):
    """Count actual service-date trips with a boardable origin before an alightable destination."""
    dates = sorted(set(dates))
    if not 1 <= len(dates) <= 10 or origin_name.casefold() == destination_name.casefold():
        raise ValueError("Choose one to ten dates and distinct stop names")
    if archive.stat().st_size > MAX_ZIP:
        raise ValueError("archive exceeds compressed byte limit")
    digest = sha256()
    with archive.open("rb") as f:
        for chunk in iter(lambda: f.read(1_048_576), b""):
            digest.update(chunk)
    with ZipFile(archive) as z:
        members = z.infolist()
        names = z.namelist()
        if (len(names) != len(set(names)) or len(names) > 128 or
                sum(m.file_size for m in members) > MAX_UNCOMPRESSED):
            raise ValueError("archive exceeds limits or has duplicate members")
        if not FILES.issubset(names) or not {"calendar.txt", "calendar_dates.txt"}.intersection(names):
            raise ValueError("required schedule files are missing")

        def rows(name):
            if name in names:
                with TextIOWrapper(z.open(name), encoding="utf-8-sig", newline="") as f:
                    yield from csv.DictReader(f, skipinitialspace=True)

        date_keys = {day.strftime("%Y%m%d"): day for day in dates}
        services = {key: set() for key in date_keys}
        for row in rows("calendar.txt"):
            for key, day in date_keys.items():
                if row["start_date"] <= key <= row["end_date"] and row[WEEKDAYS[day.weekday()]] == "1":
                    services[key].add(row["service_id"])
        for row in rows("calendar_dates.txt"):
            if row["date"] in services:
                selected = services[row["date"]]
                if row["exception_type"] == "1":
                    selected.add(row["service_id"])
                elif row["exception_type"] == "2":
                    selected.discard(row["service_id"])
        origin, destination = set(), set()
        for row in rows("stops.txt"):
            clean = row["stop_name"].strip().casefold()
            if clean == origin_name.casefold():
                origin.add(row["stop_id"])
            if clean == destination_name.casefold():
                destination.add(row["stop_id"])
        bounds = defaultdict(lambda: [None, None])
        if origin and destination:
            for row in rows("stop_times.txt"):
                hit = row["stop_id"]
                if hit not in origin and hit not in destination:
                    continue
                seq = int(row["stop_sequence"])
                pair = bounds[row["trip_id"]]
                if hit in origin and row.get("pickup_type", "") in ("0", "") and (pair[0] is None or seq < pair[0]):
                    pair[0] = seq
                if hit in destination and row.get("drop_off_type", "") in ("0", "") and (pair[1] is None or seq > pair[1]):
                    pair[1] = seq
        route_types = {row["route_id"]: row["route_type"] for row in rows("routes.txt")}
        findings = {key: Counter() for key in date_keys}
        for row in rows("trips.txt"):
            pair = bounds.get(row["trip_id"])
            kind = route_types.get(row["route_id"])
            if kind is None or (allowed_types and kind not in allowed_types) or not pair:
                continue
            if pair[0] is None or pair[1] is None or pair[0] >= pair[1]:
                continue
            for day, ids in services.items():
                if row["service_id"] in ids:
                    findings[day][kind] += 1
        return {
            "scope": "GTFS static feed evidence only; no router, timing promise, live disruptions, or city coverage verified",
            "archiveBytes": archive.stat().st_size,
            "sha256": digest.hexdigest(),
            "agencyTimezones": sorted({row["agency_timezone"] for row in rows("agency.txt")}),
            "matches": {"origin": len(origin), "destination": len(destination)},
            "routeTypesFilter": list(allowed_types),
            "observations": [{
                "localDate": day.isoformat(),
                "activeServiceIds": len(services[key]),
                "scheduledDirectTripsByRouteType": dict(sorted(findings[key].items())),
                "status": ("scheduled_segment_present" if findings[key] else
                           "anchors_not_matched" if not origin or not destination else
                           "date_no_active_service" if not services[key] else "no_matching_scheduled_segment"),
            } for key, day in date_keys.items()],
        }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archive", type=Path)
    p.add_argument("--origin", required=True)
    p.add_argument("--destination", required=True)
    p.add_argument("--date", action="append", type=date.fromisoformat, required=True)
    p.add_argument("--route-type", action="append", default=[])
    args = p.parse_args()
    print(json.dumps(inspect(args.archive, args.date, args.origin.strip(), args.destination.strip(), args.route_type),
                     ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
