"""Stage a licensed regional/national export with one bounded read per revision."""
import argparse
from datetime import date, datetime, timezone
import gzip
from hashlib import sha256
from io import BytesIO, TextIOWrapper
import json
from pathlib import Path
from runpy import run_path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

from refresh_municipal_candidate import fetch_url, METADATA_BYTES

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
ADAPTERS = {"datatourisme-jsonld": run_path(str(HERE / "stage-datatourisme.py"))["stage"]}


class BoundedText:
    def __init__(self, stream, limit=750_000_000):
        self.stream, self.remaining = stream, limit

    def read(self, n):
        if n < 0:
            raise ValueError("Unbounded export read")
        chunk = self.stream.read(min(n, self.remaining + 1))
        self.remaining -= len(chunk)
        if self.remaining < 0:
            raise ValueError("Decompressed export exceeds budget")
        return chunk


def review(profile, accepted, checked, fetch=fetch_url):
    adapter = ADAPTERS[profile["adapter"]]
    metadata = json.loads(fetch(profile["metadata"], METADATA_BYTES, "application/json"))
    if (metadata["id"], metadata["license"]) != (profile["datasetId"], profile["licence"]):
        raise ValueError("Dataset identity or licence changed")
    matches = [r for r in metadata["resources"] if r["id"] == profile["resourceId"]]
    if len(matches) != 1 or matches[0]["format"] != profile["format"]:
        raise ValueError("Pinned resource missing or changed format")
    resource = matches[0]
    registered, observed = urlsplit(profile["download"]), urlsplit(resource["url"])
    if (registered.scheme != "https" or observed.scheme not in {"http", "https"} or
            registered[1:] != observed[1:]):
        raise ValueError("Pinned export URL changed")
    version = datetime.fromisoformat(resource["last_modified"])
    if version.utcoffset() is None:
        raise ValueError("Missing publisher timezone")
    version = version.astimezone(timezone.utc)
    age = (checked - version.date()).days
    report = {"datasetId": profile["datasetId"], "resourceId": resource["id"], "publisherVersion": version.isoformat(),
              "published": False, "downloaded": False}
    if not 0 <= age <= profile["maxRevisionAgeDays"]:
        return {**report, "status": "stale-or-future-publisher-revision"}, None
    if accepted:
        if accepted["resourceId"] != resource["id"]:
            raise ValueError("Accepted version belongs to another resource")
        prior = datetime.fromisoformat(accepted["publisherVersion"])
        if version < prior:
            raise ValueError("Publisher revision regressed")
        if version == prior:
            return {**report, "status": "unchanged"}, None
    cap = profile["maxCompressedBytes"]
    if not 0 < cap <= 100_000_000 or (resource.get("filesize") or 0) > cap:
        raise ValueError("Export exceeds transfer budget")
    payload = fetch(profile["download"], cap, profile["contentType"])
    with TextIOWrapper(gzip.GzipFile(fileobj=BytesIO(payload)), encoding="utf-8") as stream:
        snapshot = adapter(BoundedText(stream), checked)
    size = len(json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")).encode())
    if not 0 < size < 600_000:
        raise ValueError("Rendered snapshot exceeds budget")
    return {**report, "status": "manual-review-required", "downloaded": True,
            "sha256": sha256(payload).hexdigest(), "eligible": snapshot["eligible"],
            "staged": len(snapshot["events"]), "municipalities": len({r["city"] for r in snapshot["events"]})}, snapshot


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--profile", choices=["france-datatourisme"], required=True)
    p.add_argument("--as-of", required=True, type=date.fromisoformat)
    p.add_argument("--accepted", type=Path)
    p.add_argument("--output-dir", required=True, type=Path)
    args = p.parse_args()
    output = args.output_dir.resolve()
    if output.exists() or ROOT / "server/events/data" in [output, *output.parents]:
        p.error("Use a new review output directory outside the runtime snapshot folder")
    profile = json.loads((HERE / ("review-profiles/" + args.profile + ".json")).read_text())
    accepted = json.loads(args.accepted.read_text()) if args.accepted else None
    report, candidate = review(profile, accepted, args.as_of)
    with TemporaryDirectory(dir=output.parent) as scratch:
        staged = Path(scratch) / "review"
        staged.mkdir()
        (staged / "review.json").write_text(json.dumps(report, indent=2) + "\n")
        if candidate is not None:
            (staged / "candidate.json").write_text(json.dumps(candidate, ensure_ascii=False) + "\n")
        staged.rename(output)
    print(json.dumps(report))


if __name__ == "__main__":
    main()
