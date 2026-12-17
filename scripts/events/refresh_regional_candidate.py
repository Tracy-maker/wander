"""Check pinned regional publisher revisions, downloading only a changed review input."""
import argparse
from datetime import date, timedelta
import json
from pathlib import Path
from runpy import run_path
from tempfile import TemporaryDirectory

from refresh_municipal_candidate import fetch_url, METADATA_BYTES

HERE = Path(__file__).parent
PROFILES = {"quebec-tourism": HERE / "review-profiles/quebec-tourism.json"}
REGIONAL = run_path(str(HERE / "stage-regional-csv.py"))


def review(profile, baseline, from_date, fetcher=fetch_url):
    metadata = json.loads(fetcher(profile["metadata"], METADATA_BYTES, "application/json"))
    resource = REGIONAL["identify_resource"](metadata, profile)
    result = {"resourceId": resource["id"], "publisherVersion": resource["last_modified"],
              "publisherHash": resource["hash"], "published": False}
    if baseline and baseline["resourceId"] != resource["id"]:
        raise ValueError("Baseline belongs to another publisher resource")
    if baseline and (baseline["publisherVersion"], baseline["publisherHash"]) == (
            result["publisherVersion"], result["publisherHash"]):
        return {**result, "status": "unchanged", "downloadedExport": False}, None
    payload = fetcher(profile["download"], resource["size"], "text/csv")
    candidate = REGIONAL["stage"](payload, metadata, profile, from_date, from_date + timedelta(days=59))
    return {**result, "status": "manual-review-required", "downloadedExport": True,
            "candidateCount": len(candidate["entries"]), "sha256": candidate["sha256"]}, candidate


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--profile", choices=PROFILES, required=True)
    parser.add_argument("--from-date", type=date.fromisoformat, required=True)
    parser.add_argument("--baseline", type=Path)
    parser.add_argument("--output-dir", type=Path, required=True)
    args = parser.parse_args()
    dest = args.output_dir.resolve()
    data = HERE.resolve().parents[1] / "server/events/data"
    if dest == data or data in dest.parents or dest.exists() or not dest.parent.is_dir():
        parser.error("Use a new review directory outside the runtime snapshot folder")
    profile = json.loads(PROFILES[args.profile].read_text(encoding="utf-8"))
    baseline = json.loads(args.baseline.read_text(encoding="utf-8")) if args.baseline else None
    result, candidate = review(profile, baseline, args.from_date)
    with TemporaryDirectory(dir=dest.parent, prefix=".regional-review-") as scratch:
        out = Path(scratch) / "review"
        out.mkdir()
        (out / "review.json").write_text(json.dumps(result, indent=2)+"\n", encoding="utf-8")
        if candidate is not None:
            (out / "candidate.json").write_text(json.dumps(candidate, ensure_ascii=False, indent=2)+"\n",
                                                encoding="utf-8")
        out.rename(dest)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
