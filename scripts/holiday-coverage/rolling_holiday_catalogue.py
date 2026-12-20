#!/usr/bin/env python3
"""Build a bounded review artefact from pinned rules and approved snapshots. No network or publishing."""
import argparse
from collections import Counter, defaultdict
from datetime import date, datetime, timezone
import json
from pathlib import Path
import tempfile

from audit_holiday_coverage import ISO_CODES, PROVIDER, VERSION, provider_dates
from stage_official_holidays import load, iso_date, validate_authorities, verified_snapshots

HERE = Path(__file__).resolve().parent


def rolling_catalogue(as_of, future_years, evidence, rules=provider_dates, codes=ISO_CODES):
    if type(future_years) is not int or not 3 <= future_years <= 5 or not 2000 <= as_of.year <= 2099:
        raise ValueError("expected 3–5 future years and a supported starting year (2000–2099)")
    years = list(range(as_of.year, min(2099, as_of.year + future_years) + 1))
    official = defaultdict(list)
    for (country, year, _day, _kind), item in sorted(evidence.items()):
        official[country, year].append(item)
    entries = {}
    for year in years:
        for country in codes:
            confirmed = official[country, year]
            candidates, status, notices = rules(country, year)
            if status == "provider_error":
                raise RuntimeError(f"holiday rule generation failed for {country}/{year}")
            occupied = {item["date"] for item in confirmed}
            estimates = []
            for day, name in sorted(candidates.items()):
                iso_date(day, year)
                if day not in occupied:
                    estimates.append({"date": day, "name": name, "scope": "national_candidate",
                                      "review_status": "rule_estimate_not_publishable", "source_url": PROVIDER})
            entries.setdefault(str(year), {})[country] = {
                "official": confirmed, "unconfirmed_rules": estimates,
                "rule_state": status, "rule_notices": notices,
            }
    summary = {}
    for year, catalogue in entries.items():
        counts = Counter(row["rule_state"] for row in catalogue.values())
        summary[year] = {
            "eligible_countries": len(catalogue),
            "countries_with_official_rows": sum(bool(r["official"]) for r in catalogue.values()),
            "countries_with_rule_estimates": sum(bool(r["unconfirmed_rules"]) for r in catalogue.values()),
            "rule_states": dict(counts),
        }
    return {"schema": 1, "as_of": as_of.isoformat(), "status": "review_only_not_runtime",
            "rules": {"source": PROVIDER, "version": VERSION}, "years": entries, "summary": summary}


def write_atomic(output, catalogue):
    # Validate all inputs and build the catalogue in memory before touching the previous result.
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=output.parent, delete=False) as temp:
        try:
            json.dump(catalogue, temp, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
            temp.write("\n")
            temp.close()
            Path(temp.name).replace(output)
        finally:
            Path(temp.name).unlink(missing_ok=True)


def main():
    cmd = argparse.ArgumentParser(description=__doc__)
    cmd.add_argument("--as-of", type=date.fromisoformat, default=datetime.now(timezone.utc).date())
    cmd.add_argument("--future-years", type=int, choices=range(3, 6), default=5)
    cmd.add_argument("--output", type=Path, required=True)
    args = cmd.parse_args()
    registry = validate_authorities(load(HERE / "national-authorities.json"))
    documents = [load(p) for p in sorted((HERE / "official-snapshots").glob("*.json"))]
    evidence = verified_snapshots(documents, registry, args.as_of)
    write_atomic(args.output, rolling_catalogue(args.as_of, args.future_years, evidence))


if __name__ == "__main__":
    main()
