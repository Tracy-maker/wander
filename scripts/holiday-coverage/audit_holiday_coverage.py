#!/usr/bin/env python3
"""Compare unverified national-rule candidates with representative app outputs."""
import argparse
from collections import Counter, defaultdict
import datetime as dt
import json
from pathlib import Path
import sys
import warnings

# ISO 3166-1 alpha-2, deliberately including territories with no provider support.
ISO_CODES = """AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW""".split()
VERSION = "0.110"
PROVIDER = "https://github.com/vacanza/holidays"

def validate_baseline(raw, years):
    if raw.get("schema") != 1 or raw.get("years") != years or not raw.get("rows"):
        raise ValueError("application baseline is missing rows or has different years")
    grouped = defaultdict(list)
    seen = set()
    for row in raw["rows"]:
        c, y, sample, zone, days = (row[k] for k in ("country", "year", "sample", "zone", "days"))
        if y not in years or not all(isinstance(v, str) and v for v in (c, sample, zone)):
            raise ValueError("invalid application sample")
        key = (c, y, sample, zone)
        if key in seen or any(dt.date.fromisoformat(d).year != y for d in days):
            raise ValueError("duplicate sample or date outside sample year")
        seen.add(key)
        grouped[c, y].append(row)
    return grouped

def provider_dates(code, year):
    import holidays
    if holidays.__version__ != VERSION:
        raise RuntimeError(f"Expected python-holidays {VERSION}, found {holidays.__version__}")
    with warnings.catch_warnings(record=True) as notices:
        warnings.simplefilter("always")
        try:
            calendar = holidays.country_holidays(code, years=year, language="en", expand=False, categories=holidays.PUBLIC)
            dates = {d.isoformat(): name for d, name in sorted(calendar.items()) if d.year == year}
            state = "candidate_dates" if dates else "no_candidate_dates"
        except NotImplementedError as e:
            dates, state = {}, "unsupported"
            return dates, state, [str(e)]
        except Exception as e:
            dates, state = {}, "provider_error"
            return dates, state, [f"{type(e).__name__}: {e}"]
    return dates, state, sorted({str(n.message) for n in notices if not issubclass(n.category, DeprecationWarning)})

def compare(code, year, samples, candidate, state, notices):
    known = [set(sample["days"]) for sample in samples]
    any_days = set().union(*known)
    # Candidate missing from most cities must not be hidden by one well-covered sample.
    missing = [
        {"date": day, "name": name, "status": "unverified", "missing_in_samples": sum(day not in a for a in known)}
        for day, name in candidate.items() if not known or any(day not in a for a in known)
    ]
    if state in {"provider_error", "unsupported", "no_candidate_dates"}:
        status = state
    elif not samples:
        status = "app_not_sampled"
    elif not any_days:
        status = "no_app_dates_in_samples"
    elif missing:
        status = "candidate_gaps_in_samples"
    else:
        status = "no_candidate_gaps_not_verified"
    return {"country":code, "year":year, "status":status, "candidate_provider_status":state,
            "provider_warnings":notices, "candidate_date_count":len(candidate),
            "app_distinct_dates_in_samples":len(any_days), "sample_count":len(samples),
            "samples_without_app_dates":[{"name":s["sample"],"zone":s["zone"]} for s in samples if not s["days"]],
            "candidate_gaps":missing}

def audit(base, years, codes, source=provider_dates):
    grouped = validate_baseline(base, years)
    rows = []
    summary = {}
    for year in years:
        year_rows = [compare(code, year, grouped[code,year], *source(code,year)) for code in codes]
        rows.extend(year_rows)
        summary[str(year)] = dict(sorted(Counter(row["status"] for row in year_rows).items()))
        summary[str(year)]["rows_with_provider_notes"] = sum(bool(r["provider_warnings"]) for r in year_rows)
    return {"schema":1, "status":"unverified_audit", "candidate_provider":{"project":PROVIDER,"version":VERSION},
            "comparison":"Date matching only. App samples do not prove national, subdivision, or city coverage. No candidate is published.",
            "sample_method":base.get("sampleMethod","representative locations"), "summary":summary, "rows":rows}

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--baseline", required=True, help="Node baseline JSON, or - for stdin")
    p.add_argument("--output", default="-", help="report JSON path (parent directory must exist), or - for stdout")
    p.add_argument("--years", nargs="+", required=True, type=int)
    p.add_argument("--countries", nargs="+", choices=ISO_CODES, default=ISO_CODES)
    args = p.parse_args()
    years = sorted(set(args.years))
    if any(y < 2000 or y > 2099 for y in years):
        p.error("years must be in 2000–2099")
    raw = json.load(sys.stdin) if args.baseline=="-" else json.loads(Path(args.baseline).read_text(encoding="utf-8"))
    report = audit(raw, years, sorted(set(args.countries)))
    body = json.dumps(report, ensure_ascii=False, indent=2)+"\n"
    if args.output == "-":
        sys.stdout.write(body)
    else:
        Path(args.output).write_text(body, encoding="utf-8")
    # Keep a diagnostic artifact but make generator faults visible to CI.
    return 2 if any(row["status"]=="provider_error" for row in report["rows"]) else 0

if __name__ == "__main__":
    raise SystemExit(main())
