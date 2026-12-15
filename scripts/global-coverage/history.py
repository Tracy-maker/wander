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


def restore(archive):
    """First accept the flat layout, then the exact older upload-artifact layout."""
    for candidate in (archive / "history.json", archive / "global-audit-output" / "history.json"):
        if candidate.is_file():
            value = json.loads(candidate.read_text(encoding="utf-8"))
            if not isinstance(value, list):
                raise ValueError(f"Invalid history ledger: {candidate}")
            return value
    raise FileNotFoundError("Prior audit artifact did not contain history.json (flat or legacy layout)")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--previous", type=Path)
    mode = p.add_mutually_exclusive_group(required=True)
    mode.add_argument("--report", type=Path)
    mode.add_argument("--restore-dir", type=Path)
    p.add_argument("--output", type=Path, required=True)
    args = p.parse_args()
    if args.restore_dir:
        if args.previous:
            p.error("--previous is only used with --report")
        write_json(args.output, restore(args.restore_dir))
        return
    history = json.loads(args.previous.read_text(encoding="utf-8")) if args.previous else []
    write_json(args.output, append(history, json.loads(args.report.read_text(encoding="utf-8"))))


if __name__ == "__main__":
    main()
