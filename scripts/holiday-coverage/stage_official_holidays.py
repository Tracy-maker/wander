#!/usr/bin/env python3
"""Stage official holiday evidence; candidate rules cannot enter this export."""
import argparse
from collections import defaultdict
from datetime import date
import json
from pathlib import Path
import re
from urllib.parse import urlsplit

from audit_holiday_coverage import ISO_CODES, validate_baseline

KINDS = {"public", "observed", "period", "collective-leave"}
ISO = set(ISO_CODES)
CANDIDATE_URL = "https://github.com/vacanza/holidays"

def unique_fields(pairs):
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError(f"duplicate JSON field: {key}")
        obj[key] = value
    return obj

def load(path):
    return json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=unique_fields)

def keys(value, expected, what):
    if not isinstance(value, dict) or set(value) != set(expected.split()):
        raise ValueError(f"invalid fields in {what}")

def nonempty(value, what):
    if not isinstance(value, str) or not value.strip() or value != value.strip() or any(ord(c)<32 for c in value):
        raise ValueError(f"invalid {what}")
    return value

def iso_date(value, year=None):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise ValueError("invalid ISO date")
    parsed = date.fromisoformat(value)
    if year is not None and parsed.year != year:
        raise ValueError("date outside snapshot year")
    return parsed

def source_url(value):
    nonempty(value, "source URL")
    p = urlsplit(value)
    if (p.scheme != "https" or not p.hostname or p.username or p.password or p.port is not None
            or any(ch.isspace() for ch in value) or "\\" in value or not p.path.startswith("/")):
        raise ValueError("source must be a plain HTTPS URL on the recorded authority host")
    return p

def validate_authorities(registry):
    keys(registry, "schema authorities", "authority registry")
    if registry["schema"] != 1 or not isinstance(registry["authorities"], list):
        raise ValueError("invalid authority registry")
    by_country = defaultdict(dict)
    for row in registry["authorities"]:
        keys(row, "country host authority_url name", "authority")
        c, h = row["country"], row["host"]
        nonempty(row["name"], "authority name")
        if c not in ISO or source_url(row["authority_url"]).hostname != h or h in by_country[c]:
            raise ValueError("unknown country, invalid authority host, or duplicate authority")
        by_country[c][h] = row
    return by_country

def verified_snapshots(documents, authorities, today):
    evidence = {}
    envelopes = set()
    for obj in documents:
        keys(obj, "schema country year scope rows", "official snapshot")
        country, year = obj["country"], obj["year"]
        if (obj["schema"] != 1 or country not in ISO or type(year) is not int or not 2000 <= year <= 2099
                or obj["scope"] != "national" or not isinstance(obj["rows"], list) or not obj["rows"]):
            raise ValueError("invalid national official snapshot")
        if (country, year) in envelopes:
            raise ValueError("duplicate/conflicting country-year snapshots")
        envelopes.add((country, year))
        for row in obj["rows"]:
            keys(row, "date name kind source_url source_locator checked_on review_status", "official row")
            day = row["date"]
            iso_date(day, year)
            for k in ("name", "source_locator"):
                nonempty(row[k], k)
            hostname = source_url(row["source_url"]).hostname
            if hostname not in authorities.get(country, {}):
                raise ValueError("source host is not approved for this country's national holiday evidence")
            if iso_date(row["checked_on"]) > today:
                raise ValueError("future source-check date")
            if row["review_status"] != "official_verified" or row["kind"] not in KINDS:
                raise ValueError("row is not an explicitly verified, confirmed national holiday")
            key = (country, year, day, row["kind"])
            if key in evidence:
                raise ValueError("duplicate/conflicting national holiday date and kind")
            evidence[key] = {**row, "country":country, "year":year, "scope":"national"}
    return evidence

def matches(candidate, observed):
    if candidate["date"] != observed.get("date") or candidate["kind"] != observed.get("kind"):
        return False
    if candidate["name"].casefold() != str(observed.get("name","")).casefold():
        return False
    prior = observed.get("source","")
    expected = candidate["source_url"]
    return prior.split("#",1)[0] == expected.split("#",1)[0] if isinstance(prior,str) else False

def stage(audit, baseline, registry, documents, today=None):
    if audit.get("schema") != 1 or audit.get("status") != "unverified_audit" or not isinstance(audit.get("rows"),list) or not audit["rows"]:
        raise ValueError("expected a nonempty unverified holiday coverage report")
    years = sorted({r["year"] for r in audit["rows"]})
    samples = validate_baseline(baseline, years)
    authorities = validate_authorities(registry)
    evidence = verified_snapshots(documents, authorities, today or date.today())
    staged, matched, out_of_window, queue = [], [], [], []
    reviewed_days = defaultdict(set)
    for k, record in sorted(evidence.items()):
        c, y, day, _ = k
        if y not in years:
            out_of_window.append(record)
            continue
        group = samples[c,y]
        if any(not isinstance(s.get("observations"), list) for s in group):
            raise ValueError("app baseline requires published observations; rerun exporter")
        n = sum(any(matches(record, o) for o in s["observations"]) for s in group)
        out = {**record, "sample_count":len(group), "matching_official_row_samples":n}
        if record["kind"] != "collective-leave":
            reviewed_days[c,y].add(day)
        if group and n == len(group):
            matched.append(out)
        else:
            staged.append({**out, "stage_status":"official_evidence_reviewable_not_published"})
    seen = set()
    for row in sorted(audit["rows"], key=lambda r: (r["country"],r["year"])):
        c, y = row["country"], row["year"]
        if c not in ISO or type(y) is not int or not 2000 <= y <= 2099 or (c,y) in seen:
            raise ValueError("invalid/duplicate country-year audit row")
        seen.add((c,y))
        current = samples[c,y]
        if type(row["sample_count"]) is not int or row["sample_count"] != len(current):
            raise ValueError("audit sample count does not match app baseline")
        pending, dates = [], set()
        for item in row["candidate_gaps"]:
            day = item["date"]
            iso_date(day,y)
            nonempty(item["name"], "candidate name")
            if day in dates or item["status"] != "unverified":
                raise ValueError("duplicate date or candidate not marked unverified")
            dates.add(day)
            if day not in reviewed_days[c,y]:
                pending.append({**item, "candidate_source":CANDIDATE_URL, "review_status":"needs_official_source"})
        if pending or not current or row["status"] in {"no_candidate_dates","unsupported","provider_error"}:
            queue.append({
                "country":c, "year":y, "scope":"national_hypothesis_only", "audit_status":row["status"],
                "sample_count":len(current), "samples_without_app_dates":row["samples_without_app_dates"],
                "official_authorities":list(authorities.get(c, {}).values()),
                "pending_candidates":pending,
            })
    return {
        "schema":1, "status":"holiday_review_only", "festival_data":"not part of holiday staging",
        "summary":{"country_years_to_review":len(queue),"official_rows_ready_to_review":len(staged),
                   "official_rows_matching_all_app_samples":len(matched),"out_of_window_official_rows":len(out_of_window)},
        "review_queue":queue,"runtime_candidates":staged,"matching_app_samples":matched,
        "out_of_window_official_rows":out_of_window,
    }

def main():
    p = argparse.ArgumentParser(description=__doc__)
    for arg in ("audit","baseline","authorities","snapshots","output"):
        p.add_argument("--"+arg, type=Path, required=True)
    args = p.parse_args()
    if not args.snapshots.is_dir():
        p.error("official snapshots directory required")
    docs = [load(path) for path in sorted(args.snapshots.glob("*.json"))]
    result = stage(load(args.audit),load(args.baseline),load(args.authorities),docs)
    # The command writes a review artifact only, never application data.
    args.output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")

if __name__ == "__main__":
    main()
