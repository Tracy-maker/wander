#!/usr/bin/env python3
"""Bounded, opt-in public-path probes. No credentials, retries, writes, or AI calls."""
import argparse
from collections import Counter
from datetime import date, datetime, timezone
import json
from math import asin, cos, isfinite, radians, sin, sqrt
from pathlib import Path
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, build_opener, HTTPRedirectHandler
from zoneinfo import ZoneInfo

from sample import PLANS, ROOT, write_json

APP = "https://wander-liard.vercel.app"
WEATHER = "https://api.open-meteo.com/v1/forecast"
RATES = "https://open.er-api.com/v6/latest/USD"
CAP = 12


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *_args, **_kwargs):
        return None


def fetch_json(url, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    headers = {"Accept": "application/json", "User-Agent": "WanderWhiz-Coverage/1.0"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    try:
        with build_opener(NoRedirect()).open(Request(url, data=data, headers=headers), timeout=24) as response:
            raw = response.read(1_500_001)
        result = json.loads(raw) if len(raw) <= 1_500_000 else None
        return ("response", result) if isinstance(result, dict) else ("logic_error", None)
    except HTTPError as e:
        if e.code == 429:
            return "rate_limited", None
        if e.code == 503:
            return "temporarily_unavailable", None
        if e.code in (500, 502, 504):
            return "service_error", None
        return ("request_rejected", None)
    except (OSError, URLError):
        return "network_failure", None
    except ValueError:
        return "logic_error", None


def haversine(lat, lng, lat2, lng2):
    a = sin(radians(lat2 - lat) / 2) ** 2 + cos(radians(lat)) * cos(radians(lat2)) * sin(radians(lng2 - lng) / 2) ** 2
    return 12742 * asin(sqrt(min(1, a)))


def finite(v):
    return type(v) in (int, float) and isfinite(v)


def check_places(data, row, radius):
    places = data.get("places")
    source = data.get("source")
    if not isinstance(places, list) or not isinstance(source, str) or not source:
        return "logic_error", "Invalid results or missing source", source
    if not places:
        return "source_empty", "Connected source returned no rows; real-world absence not established", source
    for place in places:
        if not isinstance(place, dict):
            return "logic_error", "Invalid place record", source
        lat, lng = place.get("latitude"), place.get("longitude")
        if (not finite(lat) or not finite(lng) or not -90 <= lat <= 90 or not -180 <= lng <= 180
                or not isinstance(place.get("name"), str) or not place["name"].strip()
                or haversine(row["latitude"], row["longitude"], lat, lng) > radius + .25):
            return "logic_error", "At least one place has an invalid name or is outside the requested area", source
    return "scope_checked", f"{len(places)} named rows within {radius} km; existence/opening not independently verified", source


def check_agenda(data, row, start, end):
    sources = data.get("sources")
    if not isinstance(sources, list):
        return [("logic_error", "Missing source list", [])] * 2
    # A valid data shape is not positive coverage. Preserve every limitation in
    # the observation, with serious freshness and completeness first in status.
    limitations = [status for status, active in (
        ("quota_limited", data.get("quotaLimited") is True),
        ("stale_data", data.get("stale") is True),
        ("partial_source", data.get("partial") is True),
        ("truncated_source", data.get("truncated") is True),
        ("limited_scope", data.get("limitedScope") is True),
        ("single_source", data.get("coverage") == "single-source"),
    ) if active]

    def check(kind):
        source_labels = sources if kind == "events" else ["WanderWhiz holiday dataset"]
        rows = data.get(kind)
        if not isinstance(rows, list) or not all(isinstance(x, dict) for x in rows):
            return "logic_error", "Invalid calendar response", source_labels
        try:
            for item in rows:
                if kind == "holidays":
                    if not start <= date.fromisoformat(item["day"]) <= end or not item["name"]:
                        return "logic_error", "Holiday outside requested dates or missing name", source_labels
                else:
                    first = date.fromisoformat(item["start"][:10])
                    last = date.fromisoformat((item.get("end") or item["start"])[:10])
                    if first > end or last < start or first > last or not item["title"]:
                        return "logic_error", "Event outside requested dates or missing title", source_labels
                    listed_dates = item.get("listedDates")
                    if listed_dates is not None:
                        if not isinstance(listed_dates, list):
                            return "logic_error", "Invalid listedDates collection", source_labels
                        if listed_dates and not any(start <= listed <= end for listed in map(date.fromisoformat, listed_dates)):
                            return "logic_error", "No listed occurrence on the requested dates", source_labels
        except (KeyError, TypeError, ValueError):
            return "logic_error", "Malformed calendar date or record", source_labels
        if kind == "events" and limitations:
            status = limitations[0]
            if status == "single_source" and not rows:
                status = "single_source_empty"
            notes = ", ".join(limitations)
            return status, f"{len(rows)} rows; gateway limitations: {notes}; no independent official verification", source_labels
        if not rows:
            return "source_empty", "No rows from connected sources; real-world absence not established", source_labels
        return "scope_checked", f"{len(rows)} rows overlap requested dates; official accuracy not established", source_labels
    return [check("events"), check("holidays")]


def check_weather(data, row):
    source = "Open-Meteo forecast"
    daily = data.get("daily")
    if not isinstance(daily, dict) or daily.get("time") != [row["case_date"]]:
        return "logic_error", "Forecast dates do not match requested local date", source
    try:
        valid_zone = ZoneInfo(data["timezone"])
        expected_zone = ZoneInfo(row["zone"])
        day = date.fromisoformat(row["case_date"])
        if (datetime(day.year, day.month, day.day, 12, tzinfo=valid_zone).utcoffset()
                != datetime(day.year, day.month, day.day, 12, tzinfo=expected_zone).utcoffset()):
            return "logic_error", "Forecast offset differs from expected city offset", source
    except (KeyError, ValueError, TypeError):
        return "logic_error", "Missing or invalid forecast timezone", source
    temperatures = daily.get("temperature_2m_max")
    if not isinstance(temperatures, list) or len(temperatures) != 1 or not finite(temperatures[0]):
        return "source_empty", "Forecast value is missing", source
    return "scope_checked", "Requested local date and timezone offset match; forecast not an observation", source


def check_rate(data, row, now):
    rates = data.get("rates")
    source = "ExchangeRate-API (USD base)"
    updated = data.get("time_last_update_unix")
    if (data.get("result") != "success" or data.get("base_code") != "USD" or not isinstance(rates, dict)
            or rates.get("USD") != 1 or not finite(updated) or updated > now + 300):
        return "logic_error", "Invalid provider snapshot", source
    if now - updated > 48 * 3600:
        return "stale_data", "Snapshot is over 48 hours old", source
    if any(not finite(rates.get(c)) or rates[c] <= 0 for c in (row["currency"], row["fx_target"])):
        return "source_empty", "Requested rate is missing from snapshot", source
    return "scope_checked", "Finite positive rates in fresh source snapshot; app conversion not exercised", source


def check_route(data, row):
    status = data.get("status")
    source = data.get("region") if isinstance(data.get("region"), str) else "WanderWhiz routing gateway"
    if status in ("not_covered", "no_verified_route", "unavailable"):
        return {"not_covered": "region_not_covered", "no_verified_route": "source_empty",
                "unavailable": "temporarily_unavailable"}[status], "Gateway did not supply a verified route", source
    routes = data.get("routes")
    if status != "ok" or not isinstance(routes, list) or len(routes) != 1 or not isinstance(routes[0], dict):
        return "logic_error", "Unexpected route response", source
    route = routes[0]
    legs = route.get("legs")
    if not isinstance(legs, list) or not legs or not all(isinstance(leg, dict) for leg in legs):
        return "logic_error", "Missing route legs", source
    kinds = {leg.get("geometrySource") for leg in legs if isinstance(leg.get("geometrySource"), str)}
    network = any(leg.get("geometrySource") == "street_network"
                  and isinstance(leg.get("legGeometry"), dict) and leg["legGeometry"].get("points")
                  for leg in legs)
    if (not finite(route.get("totalSeconds")) or route["totalSeconds"] <= 0
            or (row["route_mode"] in ("walk", "car") and not network)):
        return "logic_error", "Missing positive journey time or street-network geometry", source
    transit_modes = {"TRAM", "SUBWAY", "METRO", "RAIL", "BUS", "FERRY", "COACH", "TROLLEYBUS", "MONORAIL", "FUNICULAR", "GONDOLA", "CABLE_CAR", "CABLEWAY"}
    if row["route_mode"] == "transit" and not any(str(leg.get("mode", "")).upper() in transit_modes for leg in legs):
        return "source_empty", "No public-transport leg in the returned plan", source
    distances = [leg.get("distance") for leg in legs]
    if any(n is not None and (not finite(n) or n < 0) for n in distances):
        return "logic_error", "Malformed route network distance", source
    distance_detail = "network distance not verified (no complete distance supplied)"
    if all(finite(n) for n in distances):
        if sum(distances) <= 0:
            return "logic_error", "Zero network distance for distinct endpoints", source
        distance_detail = f"network distance reported: {sum(distances):.0f} m"
    return "scope_checked", f"Positive journey time; {distance_detail}; geometry sources: {', '.join(sorted(kinds)) or 'not returned'}; itinerary not independently verified", source


def execute(manifest, live=False, budget=CAP, fetcher=fetch_json, clock=time.time):
    if not 0 <= budget <= CAP:
        raise ValueError(f"request budget must be 0–{CAP}")
    results = {r["id"]: dict.fromkeys(PLANS) for r in manifest["cases"]}
    now = clock()
    attempted_at = datetime.fromtimestamp(now, timezone.utc).isoformat()
    used, cached = 0, {}
    rate_limit = set()
    def record(r, feature, status, detail, source=None, checked_at=None, query=None):
        results[r["id"]][feature] = {"status": status, "detail": detail, "source": source, "checked_at": checked_at, "query": query}
    def request(url, payload=None):
        nonlocal used
        key = url, json.dumps(payload, sort_keys=True)
        domain = url.split("/")[2]
        if key not in cached:
            if domain in rate_limit or used >= budget:
                return "not_attempted", None
            used += 1
            cached[key] = fetcher(url, payload)
            if cached[key][0] == "rate_limited":
                rate_limit.add(domain)
        return cached[key]
    def with_check(row, names, url, validate, payload=None):
        state, body = request(url, payload)
        if state == "not_attempted":
            return
        if state == "response":
            answers = validate(body)
        else:
            answers = [(state, "Public endpoint did not return usable data", url.split("/")[2])] * len(names)
        for name, (status, detail, source) in zip(names, answers, strict=True):
            record(row, name, status, detail, source, attempted_at, {"url": url, "body": payload})
    # Only known endpoints; cap the total across all providers. Keep a shared FX snapshot.
    # Rotate city order within each probe group so later feature cycles reach fresh cities.
    if live:
        pairs = json.loads((ROOT / "route-pairs.json").read_text(encoding="utf-8"))
        cohorts = {}
        for row in manifest["cases"]:
            cohorts.setdefault(row["pool"], []).append(row)
        cycle = int(date.fromisoformat(manifest["as_of"]).isocalendar().week)
        ordered = []
        for pool in ("explore", "edge", "regression"):
            group = cohorts[pool]
            offset = cycle % len(group)
            ordered.append(group[offset:] + group[:offset])
        rows = [group[n] for n in range(max(map(len, ordered))) for group in ordered if n < len(group)]
        for row in rows:
            with_check(row, ("Currency",), RATES, lambda d: [check_rate(d, row, now)])
        route_rows = [row for row in rows if row["id"] in pairs and row["route_mode"] in ("walk", "car")]
        if route_rows:
            row = route_rows[cycle % len(route_rows)]
            pair = pairs[row["id"]]
            body = {"origin": pair["origin"], "destination": pair["destination"],
                    "date": row["case_date"], "time": row["local_time"], "mode": row["route_mode"]}
            with_check(row, ("Real routes",), APP + "/api/route-estimate", lambda d: [check_route(d, row)], payload=body)
        for index, row in enumerate(rows):
            function_index = (cycle + index) % 5
            city, lat, lng = row["city"], row["latitude"], row["longitude"]
            day = date.fromisoformat(row["case_date"])
            if function_index == 0:
                params = {"city": city, "country": row["country"], "lat": lat, "lng": lng,
                          "zone": row["zone"], "from": str(day), "to": str(day)}
                with_check(row, ("Agenda / Events", "Public Holidays"), APP + "/api/events?" + urlencode(params),
                           lambda d: check_agenda(d, row, day, day))
            elif function_index in (1, 2, 3):
                feature = {1: "Explore", 2: "Food", 3: "Things to Do"}[function_index]
                radius = (8, 10, 12)[index % 3] if feature != "Food" else 10
                params = {"lat": lat, "lng": lng, "type": "restaurants" if feature == "Food" else "attractions",
                          "radius": radius, "city": city}
                if feature == "Explore":
                    params["category"] = ("culture", "landmarks", "nature")[cycle % 3]
                with_check(row, (feature,), APP + "/api/discover?" + urlencode(params),
                           lambda d: [check_places(d, row, radius)])
            elif function_index == 4:
                dates = {"start_date": str(day), "end_date": str(day)}
                params = {"latitude": lat, "longitude": lng, "timezone": row["zone"],
                          "daily": "temperature_2m_max", **dates}
                with_check(row, ("Weather",), WEATHER + "?" + urlencode(params), lambda d: [check_weather(d, row)])
    cases = []
    for row in manifest["cases"]:
        for f, result in results[row["id"]].items():
            if result is not None:
                continue
            detail = {"World Clock": "Requires app/browser verification of selected city and rendered time",
                      "Pip": "Use separate browser fixture or explicitly authorized limited real model run",
                      "My Trip": "Requires browser flow using a disposable trip; no production writes",
                      "What If": "Requires the separate browser decision flow and verified route inputs"}.get(f)
            record(row, f, "not_attempted",
                   detail or "No live check allocated to this city-feature pair")
        cases.append({**row, "checks": results[row["id"]]})
    summary = {}
    for feature in PLANS:
        counts = Counter(c["checks"][feature]["status"] for c in cases)
        summary[feature] = {"attempted": sum(v for k, v in counts.items() if k not in ("not_attempted", "not_applicable")),
                            "status_counts": dict(counts)}
    return {"manifest": manifest, "scope": "Sampled smoke checks; scope checks are not official independent verification",
            "live": live, "request_budget": budget, "requests_used": used, "per_feature": summary, "cases": cases}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--manifest", required=True, type=Path)
    p.add_argument("--output", required=True, type=Path)
    p.add_argument("--live", action="store_true")
    p.add_argument("--budget", type=int, default=CAP)
    args = p.parse_args()
    write_json(args.output, execute(json.loads(args.manifest.read_text(encoding="utf-8")), args.live, args.budget))


if __name__ == "__main__":
    main()
