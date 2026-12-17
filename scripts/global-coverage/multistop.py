#!/usr/bin/env python3
"""Replay route checks from explicit evidence; never contacts a provider."""
import argparse
from collections import Counter
from datetime import date
import json
from pathlib import Path

from probe import finite
from sample import MIX, REGIONS, hash_key, write_json
from shared_road_smoke import assess

MODES = ("walk", "car")
FAILURES = {"rate_limited", "network_failure", "temporarily_unavailable",
            "service_error", "request_rejected", "logic_error"}


def plan(manifest, anchors):
    """Reuse the global cohort, including cities without verified route anchors."""
    rows = []
    for city in manifest["cases"]:
        anchor = anchors.get(city["id"])
        if anchor and (anchor["country"] != city["country"] or anchor["zone"] != city["zone"]):
            raise ValueError(f"Mismatched route anchor scope: {city['id']}")
        points = anchor["points"] if anchor else []
        if anchor and (len(points) < 3 or len(points) > 6
                       or len(anchor.get("labels", [])) != len(points) or not anchor.get("source")
                       or any(len(p) != 2 or not all(finite(n) for n in p)
                              or abs(p[0]) > 90 or abs(p[1]) > 180 for p in points)
                       or len(set(map(tuple, points))) != len(points)):
            raise ValueError(f"Invalid route anchors: {city['id']}")
        for mode in MODES:
            local_date = date.fromisoformat(city["case_date"]).isoformat()
            requests = [dict(origin=a, destination=b, mode=mode, date=local_date, time="09:00")
                        for a, b in zip(points, points[1:])]
            task = {k: city[k] for k in ("id", "city", "country", "region", "pool", "zone")}
            task.update(mode=mode, labels=anchor["labels"] if anchor else [],
                        source=anchor["source"] if anchor else None, requests=requests)
            task["case_key"] = hash_key(task)
            rows.append(task)
    return {"schema": 1, "scope": "sampled city–date–mode plans, not worldwide coverage",
            "manifest_hash": hash_key(manifest), "seed": manifest["seed"],
            "as_of": manifest["as_of"], "cases": rows}


def analyse(agenda, samples):
    """All submitted observations are isolated by environment/build/run."""
    evidence = {}
    if samples:
        if samples["plan_hash"] != hash_key(agenda):
            raise ValueError("Evidence did not use this exact plan")
        if not all(samples.get(k) for k in ("environment", "build", "checked_at")):
            raise ValueError("Evidence needs environment, build, and check timestamp")
        if samples["environment"] not in ("preview", "production", "loopback", "fixture"):
            raise ValueError("Unknown evidence environment")
        cases = {row["case_key"]: row for row in agenda["cases"]}
        for item in samples["observations"]:
            key, index = item["case_key"], item["leg"]
            if (key not in cases or type(index) is not int or not
                    0 <= index < len(cases[key]["requests"]) or (key, index) in evidence):
                raise ValueError("Unexpected or duplicate observed route leg")
            evidence[key, index] = item
    hosted = bool(samples and samples["environment"] in ("preview", "production"))
    result = []
    for case in agenda["cases"]:
        legs = []
        for index, req in enumerate(case["requests"]):
            entry = evidence.get((case["case_key"], index))
            if not entry:
                legs.append({"status": "not_attempted"})
            elif entry.get("status") in FAILURES:
                legs.append({"status": entry["status"]})
            elif entry.get("status") == "response" and isinstance(entry.get("body"), dict):
                legs.append(assess(entry["body"], {"pairs": (req["origin"], req["destination"]),
                                                 "zone": case["zone"]}, req["mode"], req["date"]))
            else:
                raise ValueError("Observation must provide a response or classified request failure")
        statuses = [leg["status"] for leg in legs]
        if not statuses:
            state = "no_reviewed_anchors"
        elif all(status == "verified_geometry" for status in statuses):
            state = "complete_geometry"
        elif all(status == "not_attempted" for status in statuses):
            state = "not_attempted"
        elif "not_attempted" in statuses:
            state = "partial_execution"
        elif "verified_geometry" in statuses:
            state = "partial_geometry"
        else:
            state = "fully_attempted_no_verified_geometry"
        result.append({**case, "state": state, "legs": legs,
                       "distanceMetres": sum(leg["distanceMetres"] for leg in legs) if state == "complete_geometry" else None})
    def summary(rows):
        counts = Counter(row["state"] for row in rows)
        fully = sum(counts[k] for k in ("complete_geometry", "partial_geometry",
                                       "fully_attempted_no_verified_geometry"))
        unique = {row["country"] for row in rows}
        passed = {row["country"] for row in rows if row["state"] == "complete_geometry"}
        leg_counts = Counter(leg["status"] for row in rows for leg in row["legs"])
        return {"selected_city_mode_pairs": len(rows), "selected_countries": len(unique),
                "countries_with_at_least_one_complete_sample": len(passed),
                "fully_attempted_city_mode_pairs": fully,
                "hosted_complete_geometry_per_fully_attempted": (
                    {"numerator": counts["complete_geometry"], "denominator": fully} if hosted and fully else None),
                "complete_geometry_per_fully_attempted": (
                    {"numerator": counts["complete_geometry"], "denominator": fully} if fully else None),
                "states": dict(counts), "leg_outcomes": dict(leg_counts)}
    return {"schema": 1, "scope": "Geometry/leg audit only; not browser or independent accuracy proof. "
            "Every departure is checked at the same local 09:00, not a transit schedule or travel-day simulation.",
            "independent_accuracy": None, "browser_rendering": None, "public_transport": "not_attempted",
            "evidence": {k: samples[k] for k in ("environment", "build", "checked_at")} if samples else None,
            "summary": summary(result),
            "lanes": {lane: summary([r for r in result if r["pool"] == lane]) for lane in MIX},
            "continents": {region: summary([r for r in result if r["region"] == region])
                                                        for region in REGIONS}, "cases": result}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--anchors", required=True, type=Path)
    parser.add_argument("--evidence", type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--plan-only", action="store_true")
    args = parser.parse_args()
    def read(path):
        return json.loads(path.read_text(encoding="utf-8"))
    planned = plan(read(args.manifest), read(args.anchors))
    if args.plan_only:
        write_json(args.output, {**planned, "plan_hash": hash_key(planned)})
    else:
        write_json(args.output, analyse(planned, read(args.evidence) if args.evidence else None))


if __name__ == "__main__":
    main()
