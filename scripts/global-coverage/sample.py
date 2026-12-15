#!/usr/bin/env python3
"""Select reproducible coverage cases. No network access or product configuration."""
import argparse
import csv
from datetime import date, timedelta
import hashlib
import json
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent
REGIONS = ("Africa", "Asia", "Europe", "North America", "South America", "Oceania")
PLANS = ("Explore", "Food", "Things to Do", "Agenda / Events", "Public Holidays", "Weather",
         "Currency", "World Clock", "Real routes", "Pip", "My Trip", "What If")
MIX = {"regression": 6, "explore": 10, "edge": 4}


def hash_key(*parts):
    return hashlib.sha256(json.dumps(parts, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()


def cities(path=ROOT / "cities.tsv"):
    with path.open(encoding="utf-8", newline="") as file:
        rows = list(csv.DictReader(file, delimiter="|"))
    if len({row["id"] for row in rows}) != len(rows):
        raise ValueError("city IDs must be unique")
    for row in rows:
        row["latitude"], row["longitude"] = float(row["latitude"]), float(row["longitude"])
        if (not -90 <= row["latitude"] <= 90 or not -180 <= row["longitude"] <= 180
                or row["region"] not in REGIONS or row["pool"] not in MIX
                or (row["pool"] == "edge") != bool(row["edge"])):
            raise ValueError(f"invalid city {row['id']}")
        ZoneInfo(row["zone"])
    return rows


def select(as_of, seed, rows, history):
    rows = sorted(rows, key=lambda row: row["id"])
    fixed = [r for r in rows if r["pool"] == "regression"]
    explore = [r for r in rows if r["pool"] == "explore"]
    edge = [r for r in rows if r["pool"] == "edge"]
    if len(fixed) != MIX["regression"] or len(explore) < MIX["explore"] or len(edge) < MIX["edge"]:
        raise ValueError("catalogue must support exactly 6 regression, 10 rotating and 4 edge per round")
    recency = {}
    for run in history:
        if run["as_of"] >= as_of.isoformat():
            continue  # Same round reruns and future history do not affect replay.
        for city_id in run["selected_ids"]:
            recency[city_id] = max(run["as_of"], recency.get(city_id, ""))
    drawn = []
    dimensions = ("kind", "economy", "language", "currency", "rail")
    def pick(pool, group):
        distinct = {key: {r[key] for r in group} for key in dimensions}
        used_country = {r["country"] for r in group}
        used_edge = {r["edge"] for r in group}
        return min(pool, key=lambda r: (
            r["country"] in used_country, bool(r["edge"]) and r["edge"] in used_edge,
            recency.get(r["id"], ""),
            -sum(r[key] not in distinct[key] for key in dimensions),
            hash_key(seed, r["id"]),
        ))
    for region in sorted(REGIONS, key=lambda r: hash_key(seed, r)):
        group = [r for r in explore if r["region"] == region]
        if not group:
            raise ValueError(f"missing exploration stratum: {region}")
        drawn.append(pick(group, drawn))
    while len(drawn) < MIX["explore"]:
        pool = [r for r in explore if r not in drawn]
        min_count = min(sum(d["region"] == r["region"] for d in drawn) for r in pool)
        drawn.append(pick([r for r in pool if sum(d["region"] == r["region"] for d in drawn) == min_count], drawn))
    edges = []
    while len(edges) < MIX["edge"]:
        edges.append(pick([r for r in edge if r not in edges], edges))
    edge_cases = json.loads((ROOT / "edge-cases.json").read_text(encoding="utf-8"))
    cases = []
    for r in fixed + drawn + edges:
        n = int(hash_key(seed, "query", r["id"])[:8], 16)
        # Current near-term week usually stays within public weather/route forecast windows.
        day = as_of + timedelta(days=n % 7)
        cases.append({**r, "case_date": str(day), "local_time": ("08:30", "13:00", "17:30")[n % 3],
                      "route_mode": ("walk", "car", "transit")[(n // 3) % 3],
                      "fx_target": "EUR" if r["currency"] == "USD" else "USD"})
        if r["pool"] == "edge":
            cases[-1]["manual_scenario"] = edge_cases[r["id"]]
    return cases


def manifest(as_of, seed, rows, history):
    cases = select(as_of, seed, rows, history)
    return {"schema": 1, "as_of": str(as_of), "seed": seed, "mix": MIX,
            "catalogue_hash": hash_key(sorted(rows, key=lambda r: r["id"])),
            "history_hash": hash_key(history), "features": PLANS, "cases": cases,
            "scope": "Curated stratified test cohort, not a global coverage estimate."}


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--date", type=date.fromisoformat, default=date.today())
    parser.add_argument("--seed")
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--history", type=Path)
    args = parser.parse_args()
    history = json.loads(args.history.read_text(encoding="utf-8")) if args.history else []
    week = args.date.isocalendar()
    write_json(args.output, manifest(args.date, args.seed or f"{week.year}-W{week.week:02}", cities(), history))


if __name__ == "__main__":
    main()
