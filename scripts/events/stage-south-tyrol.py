"""Build review-bounded CC0 event rows from local official Open Data Hub responses."""
import argparse
from datetime import date
import json
from pathlib import Path
from urllib.parse import urlsplit

ORIGINS = {"www.boclassic.it", "www.merano-suedtirol.it", "stadtbibliothek-brixen.it", "www.suedtirol.info"}
BOUNDS = (46.1, 47.2, 10.3, 12.6)


def stage(inputs, review, checked, expires):
    if not 0 <= (expires - checked).days <= 14:
        raise ValueError("Review window exceeds 14 days")
    rows = {}
    for path in inputs:
        if path.stat().st_size > 2_000_000:
            raise ValueError("Review response too large")
        items = json.loads(path.read_text())["Items"]
        if not isinstance(items, list) or len(items) > 100:
            raise ValueError("Invalid candidate list")
        for row in items:
            rows[row["Id"]] = row
    events = []
    for witness in review:
        rid, day = witness["id"], date.fromisoformat(witness["date"])
        raw = rows[rid]
        link = urlsplit(witness["url"])
        lat, lng = raw["Latitude"], raw["Longitude"]
        updated = date.fromisoformat(raw["LastChange"][:10])
        if (raw["Active"] is not True or raw["OdhActive"] is not True or
            raw["LicenseInfo"]["License"] != "CC0" or raw["LicenseInfo"]["ClosedData"] is not False or
            not BOUNDS[0] <= lat <= BOUNDS[1] or not BOUNDS[2] <= lng <= BOUNDS[3] or
            not checked <= day or updated > checked or link.scheme != "https" or link.netloc not in ORIGINS):
            raise ValueError("Unverified listing metadata: " + rid)
        if not any(s.get("From") == s.get("To") == str(day)+"T00:00:00"
                   and s.get("Cancelled") == "0" and s.get("IsCancelled") is not True
                   and s.get("Active") is not False for s in raw["EventDate"]):
            raise ValueError("Exact session missing or cancelled: " + rid)
        events.append({**witness, "lat":round(lat,6), "lng":round(lng,6), "updatedOn":str(updated),
                       "publisher":"South Tyrol Open Data Hub / LTS"})
    return {"country":"IT","zone":"Europe/Rome","checkedOn":str(checked),"expiresOn":str(expires),"events":events}


if __name__ == "__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--review",type=Path,required=True)
    p.add_argument("--checked",type=date.fromisoformat,required=True)
    p.add_argument("--expires",type=date.fromisoformat,required=True)
    p.add_argument("--output",type=Path,required=True)
    p.add_argument("input",type=Path,nargs="+")
    a=p.parse_args()
    data=stage(a.input,json.loads(a.review.read_text()),a.checked,a.expires)
    a.output.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n")
