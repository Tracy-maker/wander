"""Pre-merge route capability gate. Inputs are saved route manifests; no HTTP."""
import argparse
import json
from pathlib import Path
import math
import sys

MODES = {"walk", "car", "transit"}


def _number(n, limit):
    return type(n) in (int, float) and math.isfinite(n) and abs(n) <= limit


def _regions(manifest):
    rows = manifest.get("regions")
    if manifest.get("version") != 1 or not isinstance(rows, list) or len(rows) > 400:
        raise ValueError("Unknown route manifest")
    for row in rows:
        bounds, modes = row.get("bounds"), row.get("modes")
        if (not isinstance(bounds, list) or len(bounds) != 4
                or not all(_number(n, cap) for n, cap in zip(bounds, (90, 90, 180, 180)))
                or bounds[0] >= bounds[1] or bounds[2] == bounds[3]
                or not isinstance(modes, list) or not modes
                or not all(isinstance(m, str) and m in MODES for m in modes)):
            raise ValueError("Invalid region bounds or mode")
        yield bounds, set(modes)


def _cover(regions, point):
    lat, lng = point
    return set().union(*(modes for (south, north, west, east), modes in regions
                         if south <= lat <= north and
                         (west <= lng <= east if west <= east else lng >= west or lng <= east)))


def compare(main, preview, checks):
    if not isinstance(checks, list) or not 1 <= len(checks) <= 200:
        raise ValueError("A checked set of journey anchors is required")
    legacy, candidate = list(_regions(main)), list(_regions(preview))
    seen, rows = set(), []
    for check in checks:
        label, points = check.get("id"), check.get("points")
        if (not isinstance(label, str) or not label.strip() or label in seen
                or not isinstance(points, list) or not 2 <= len(points) <= 16
                or not all(isinstance(p, list) and len(p) == 2
                           and _number(p[0], 90) and _number(p[1], 180) for p in points)):
            raise ValueError("Invalid or duplicate journey anchor")
        seen.add(label)
        before = set.intersection(*(_cover(legacy, p) for p in points))
        after = set.intersection(*(_cover(candidate, p) for p in points))
        expected = check.get("minimumMainModes", [])
        if not isinstance(expected, list) or not all(isinstance(x, str) and x in MODES for x in expected):
            raise ValueError("Invalid legacy control modes")
        rows.append({"id": label, "anchorCount": len(points), "main": sorted(before),
                     "preview": sorted(after), "lost": sorted(before - after),
                     "missingMainBaseline": sorted(set(expected) - before)})
    return {"scope": "configured at all anchors, not runtime or connected graph proof",
            "preMergeGate": "hold" if any(r["lost"] or r["missingMainBaseline"] for r in rows) else "configuration-matches",
            "journeys": rows}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("main", "preview", "checks"):
        parser.add_argument(name, type=Path)
    a = parser.parse_args()
    report = compare(*(json.loads(p.read_text(encoding="utf-8")) for p in (a.main, a.preview, a.checks)))
    print(json.dumps(report, indent=2))
    return 2 if report["preMergeGate"] == "hold" else 0


if __name__ == "__main__":
    sys.exit(main())
