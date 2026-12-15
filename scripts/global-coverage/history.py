#!/usr/bin/env python3
"""Carry prior manifests and feature outcomes forward, bounded to two years of weekly runs."""
import argparse
import json
from pathlib import Path

from sample import write_json


def append(history, report):
    plan = report["manifest"]
    key = plan["as_of"], plan["seed"], plan["catalogue_hash"]
    previous = {tuple(r["key"]): r for r in history}
    # Keep genuinely observed previous evidence if this round is later replayed offline.
    observed = dict(previous.get(key, {}).get("observations", {}))
    for case in report["cases"]:
        for feature, result in case["checks"].items():
            if result["status"] not in ("not_attempted", "not_applicable"):
                observed[f'{case["id"]}:{feature}'] = {
                    "country": case["country"], "city": case["city"], "case_date": case["case_date"], **result}
    previous[key] = {"key": key, "as_of": key[0], "seed": key[1], "selected_ids": [r["id"] for r in plan["cases"]],
                     "observations": observed}
    return [previous[k] for k in sorted(previous)[-104:]]


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--previous", type=Path)
    p.add_argument("--report", type=Path, required=True)
    p.add_argument("--output", type=Path, required=True)
    args = p.parse_args()
    history = json.loads(args.previous.read_text(encoding="utf-8")) if args.previous else []
    write_json(args.output, append(history, json.loads(args.report.read_text(encoding="utf-8"))))


if __name__ == "__main__":
    main()
