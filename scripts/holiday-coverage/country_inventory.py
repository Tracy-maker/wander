#!/usr/bin/env python3
"""Join offline holiday, event and transit evidence at ISO country/region level."""
import argparse
from collections import Counter, defaultdict
from datetime import date, datetime, timezone
import json
from pathlib import Path
from urllib.parse import urlsplit

from audit_holiday_coverage import ISO_CODES

ISO = set(ISO_CODES)


def group(rows, key):
    grouped = defaultdict(list)
    for row in rows:
        grouped[key(row)].append(row)
    return grouped


def sources(rows):
    return sorted({event["source"] for event in rows if event.get("source")})


def inventory(as_of, years, baseline=None, events=None, routing=None):
    if baseline and (baseline.get("schema") != 1 or not isinstance(baseline.get("countryRows"), list)):
        raise ValueError("holiday baseline is not a country-only export")
    if events and (events.get("version") != 1 or events.get("mode") != "offline-source-routing-inventory"):
        raise ValueError("event input is not an offline routing inventory")
    direct = group((baseline or {}).get("countryRows", []), lambda row: (row["country"], row["year"]))
    samples = group((baseline or {}).get("rows", []), lambda row: (row["country"], row["year"]))
    event_samples = group((events or {}).get("rows", []), lambda row: row.get("country"))
    profiles = defaultdict(list)
    route_regions = []
    if routing:
        manifest = routing.get("manifest")
        if (routing.get("schema") != 1 or not isinstance(manifest, dict) or manifest.get("version") != 1
                or not isinstance(manifest.get("regions"), list) or not isinstance(routing.get("mappings"), list)):
            raise ValueError("expected a captured route manifest version 1 and explicit mappings")
        observed_on = date.fromisoformat(routing["observed_on"])
        if observed_on > as_of:
            raise ValueError("capability observation cannot come from the future")
        mappings = {}
        for mapping in routing["mappings"]:
            country, region_id = mapping["country"], mapping["region_id"]
            region_code = mapping.get("region_code")
            provenance = urlsplit(mapping["source"])
            if (country not in ISO or not isinstance(region_id, str) or not region_id or
                    (region_code and not region_code.startswith(country + "-")) or
                    provenance.scheme != "https" or not provenance.hostname):
                raise ValueError("expected an explicit sourced country/region assignment")
            key = (region_id, country, region_code)
            if key in mappings:
                raise ValueError("duplicate capability region mapping")
            mappings[key] = mapping
        by_region = group(mappings.values(), lambda row: row["region_id"])
        seen = set()
        for city_region in manifest["regions"]:
            region_id = city_region.get("id")
            modes = city_region.get("modes")
            if not isinstance(region_id, str) or not region_id or region_id in seen or not isinstance(modes, list):
                raise ValueError("invalid or duplicate capability region")
            seen.add(region_id)
            if "transit" not in modes:
                continue
            route_regions.append({"region_id": region_id, "observed_on": observed_on.isoformat(),
                                  "explicit_jurisdictions": len(by_region[region_id])})
            for row in by_region[region_id]:
                end = date.fromisoformat(row["valid_through"]) if row.get("valid_through") else None
                validity = urlsplit(row.get("validity_evidence") or "")
                if end and (validity.scheme != "https" or not validity.hostname):
                    raise ValueError("dated route evidence requires an HTTPS provenance link")
                stale = end is not None and end < as_of
                profiles[row["country"]].append({
                    **row, "observed_on": observed_on.isoformat(), "scope": "manifest-region-only",
                    "status": "source_stale" if stale else "configured" if observed_on == as_of else "unknown",
                    "freshness": "stale" if stale else "within_dated_window" if end else "unknown",
                })
    countries = []
    for country in ISO_CODES:
        holiday = []
        for year in years:
            audited = direct[country, year]
            if len(audited) > 1:
                raise ValueError("duplicate holiday country-year probe")
            raw_country = [entry for row in audited for entry in row["observations"]]
            observations = [entry for row in samples[country, year] for entry in row.get("observations", [])]
            sample_count = len(samples[country, year])
            holiday.append({
                "year": year,
                "status": "configured" if raw_country or observations else "missing_source" if audited and sample_count else "unknown",
                "scope": "country-only-app-output" if raw_country else "representative-location-output" if observations else None,
                "country_only_entries": len(raw_country) if audited else None,
                "sampled_locations": sample_count,
                "samples_with_output": sum(bool(row.get("observations")) for row in samples[country, year]),
                "sources": sources(raw_country + observations),
                # Preserve authored place labels, do not guess administrative IDs
                # or interpret a regional observation as its entire jurisdiction.
                "observed_scope_labels": sorted({entry["scope"] for entry in raw_country + observations
                                                 if entry.get("scope")}),

            })
        sampled = event_samples[country]
        provider_profiles = Counter(row["tier"] for row in sampled)
        planned = sorted({name for row in sampled for name in row["plannedProviders"]})
        cities_without_source = provider_profiles["no-source-planned"]
        event_status = "configured" if planned else "missing_source" if sampled and cities_without_source == len(sampled) else "unknown"
        transit = profiles[country]
        transit_status = (
            "configured" if any(row["status"] == "configured" for row in transit) else
            "source_stale" if any(row["status"] == "source_stale" for row in transit) else "unknown"
        )
        countries.append({
            "country": country, "holidays": holiday,
            "events": {"status": event_status, "scope": "sampled-cities-only" if sampled else None,
                       "sampled_cities": len(sampled), "provider_profiles": dict(sorted(provider_profiles.items())),
                       "planned_providers": planned,
                       "cities_with_click_through_directory": sum(bool(row.get("directories")) for row in sampled),
                       "window": (events or {}).get("window")},
            "transit": {"status": transit_status, "scope": "explicitly-mapped-manifest-regions" if transit else None,
                        "profiles": sorted(transit, key=lambda row: (row["region_id"], row.get("region_code") or ""))},
        })
    summary = {
        "iso_countries_and_territories": len(countries),
        "holiday_country_years": dict(sorted(Counter(row["status"] for c in countries for row in c["holidays"]).items())),
        "event_country_rows": dict(sorted(Counter(c["events"]["status"] for c in countries).items())),
        "transit_country_rows": dict(sorted(Counter(c["transit"]["status"] for c in countries).items())),
    }
    return {
        "schema": 1, "as_of": as_of.isoformat(), "years": list(years), "summary": summary,
        "inputs_present": {"holiday_baseline": bool(baseline), "event_source_audit": bool(events),
                           "captured_route_capability_manifest": bool(routing)},
        "transit_manifest_regions": sorted(route_regions, key=lambda row: row["region_id"]),
        "caveats": [
            "Configured means an app output or registered source exists in the indicated scope. It does not mean a complete, verified or reachable country service.",
            "Missing source means none found by the stated input and scope, not no holidays, events or real transport. Unknown means insufficient evidence.",
            "Event evidence belongs only to sampled cities; general fallbacks and link-only directories are counted separately. They are not country-wide feeds.",
            "Holiday samples do not imply national or regional coverage. The audit does not import candidate holiday dates or publish anything.",
            "Route rows are explicitly mapped regions of a captured manifest, not province-wide feeds. No city ID, bounds or provider name implies a country. Missing or older capability evidence is unknown; only a cited source end date can show staleness. No live routing call is made.",
        ],
        "countries": countries,
    }


def read_optional(path):
    if path and path.is_file() and path.stat().st_size:
        payload = json.loads(path.read_text(encoding="utf-8"))
        if payload.get("status") != "unavailable":
            return payload
    return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", type=Path)
    parser.add_argument("--events", type=Path)
    parser.add_argument("--routing", type=Path)
    parser.add_argument("--as-of", type=date.fromisoformat, default=datetime.now(timezone.utc).date())
    parser.add_argument("--years", type=int, nargs="+")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    baseline = read_optional(args.baseline)
    years = sorted(set(args.years or (baseline or {}).get("years", [args.as_of.year, args.as_of.year + 1])))
    result = inventory(args.as_of, years, baseline, read_optional(args.events), read_optional(args.routing))
    args.output.write_text(json.dumps(result, indent=2, ensure_ascii=False)+"\n", encoding="utf-8")
    print(json.dumps(result["summary"], ensure_ascii=False))


if __name__ == "__main__":
    main()
