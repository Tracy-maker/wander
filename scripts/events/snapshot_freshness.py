"""Report checked-in open event snapshot freshness without calling providers."""
import argparse
from datetime import date, timedelta
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2] / "server" / "events" / "data"
WARNING_DAYS = 9  # Enough notice before the next weekly review.


def civil_date(value):
    day = date.fromisoformat(value)
    if str(day) != value:
        raise ValueError("Expected ISO civil date")
    return day


def estonia_last_day(rows):
    return max(civil_date(row["event"]["end"]) for row in rows)


def last_listing_day(row):
    schedule = row.get("verifiedSchedule")
    if schedule is not None:
        start = civil_date(schedule["from"])
        end = civil_date(schedule["to"])
        if start != civil_date(row["date"]) or not timedelta(0) <= end - start <= timedelta(days=365):
            raise ValueError("Invalid verified listing window")
        return end
    return civil_date(row.get("date") or row["end"])


def australian_reviewed_window(data, checked, expiry):
    # The reviewed AU adapter groups records by locality; each entry declares
    # its exact published civil dates, rather than an uninterrupted date span.
    # Match its runtime expiration constraints without treating a future local
    # check day (e.g. Sydney already tomorrow in UTC) as malformed metadata.
    cities = data.get("cities")
    if not isinstance(cities, list) or not 1 <= len(cities) <= 40:
        raise ValueError("Missing or oversized Australian reviewed localities")
    if not timedelta(0) <= expiry - checked <= timedelta(days=14):
        raise ValueError("Invalid Australian review window")
    rows = []
    last = None
    for city in cities:
        entries = city.get("entries")
        if not isinstance(entries, list) or not 1 <= len(entries) <= 50:
            raise ValueError("Missing or oversized Australian reviewed entries")
        for entry in entries:
            raw = entry.get("dates")
            if not isinstance(raw, list) or not raw:
                raise ValueError("Missing Australian reviewed listing dates")
            days = [civil_date(day) for day in raw]
            if days != sorted(set(days)) or any(day < checked or day > expiry for day in days):
                raise ValueError("Invalid Australian reviewed listing dates")
            rows.append(entry)
            last = days[-1] if last is None else max(last, days[-1])
    return rows, last


def checked_in_snapshot(path, today):
    data = json.loads(path.read_text(encoding="utf-8"))
    checked = civil_date(data["checkedOn"])
    if path.name == "australia-reviewed-events.json":
        expiry = civil_date(data["expiresOn"])
        rows, last = australian_reviewed_window(data, checked, expiry)
    else:
        rows = data.get("entries", data.get("events"))
        if not isinstance(rows, list) or not rows:
            raise ValueError("Missing event rows")
        if path.name == "estonia-open.json":
            # This monthly adapter drops unreviewed data 35 days after the
            # recorded source check; the runtime rule lives in estonia-open.mts.
            expiry = checked + timedelta(days=35)
            last = estonia_last_day(rows)
        else:
            expiry = civil_date(data["expiresOn"])
            last = max(last_listing_day(row) for row in rows)
    if expiry < checked:
        raise ValueError("Expiry predates the source check")
    deadline = min(expiry, last)
    left = (deadline - today).days
    if checked > today:
        status = "not-yet-valid"
    elif expiry < today:
        status = "snapshot-expired"
    elif last < today:
        status = "schedule-ended"
    elif left <= WARNING_DAYS:
        status = "refresh-due"
    else:
        status = "within-window"
    return {"snapshot": path.name, "checkedOn": str(checked), "expiresOn": str(expiry),
            "lastListingDay": str(last), "daysUntilUnavailable": left, "status": status, "records": len(rows)}


def audit(root, today):
    if not root.is_dir():
        raise ValueError("Snapshot directory not found")
    paths = sorted(root.glob("*.json"))
    if not paths:
        raise ValueError("No checked-in event snapshots found")
    rows = []
    for path in paths:
        try:
            rows.append(checked_in_snapshot(path, today))
        except (OSError, AttributeError, ValueError, KeyError, TypeError) as exc:
            rows.append({"snapshot": path.name, "status": "invalid-snapshot", "error": str(exc)})
    return {"asOf": str(today), "warningWindowDays": WARNING_DAYS, "providerRequests": 0,
            "note": "Offline expiry and listing horizon only. Not live event coverage.", "snapshots": rows}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--as-of", type=civil_date, required=True, help="Report civil day (YYYY-MM-DD)")
    parser.add_argument("--output", type=Path, required=True, help="JSON report destination")
    parser.add_argument("--markdown", type=Path, help="Append a concise summary for existing CI")
    args = parser.parse_args()
    report = audit(ROOT, args.as_of)
    args.output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    if args.markdown:
        with args.markdown.open("a", encoding="utf-8") as summary:
            summary.write("\n## Event snapshot freshness (offline, not live coverage)\n\n")
            for row in report["snapshots"]:
                detail = f" · {row['daysUntilUnavailable']} days to the earlier cutoff" if "daysUntilUnavailable" in row else ""
                summary.write(f"- {row['snapshot']}: {row['status']}{detail}\n")
    for row in report["snapshots"]:
        if row["status"] != "within-window":
            print(f"::warning title=Event snapshot refresh review::{row['snapshot']}: {row['status']}")
    # Only bad metadata is a failed verification. Valid-but-old snapshots
    # already fail closed at runtime and must not block unrelated work.
    return any(row["status"] == "invalid-snapshot" for row in report["snapshots"])


if __name__ == "__main__":
    sys.exit(main())
