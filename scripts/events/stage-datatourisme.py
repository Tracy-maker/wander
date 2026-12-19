"""Convert a local DATAtourisme JSON-LD .gz export to a bounded Agenda snapshot."""
from argparse import ArgumentParser
from collections import defaultdict
from datetime import date, timedelta
import gzip
import json
import math
from pathlib import Path
import re
import unicodedata
from urllib.parse import urlsplit

SOURCE = "https://www.data.gouv.fr/datasets/donnees-touristiques-de-la-base-datatourisme"
LICENCE = "https://www.data.gouv.fr/pages/legal/licences/etalab-2.0/"
CATEGORIES = {"Concert": "Music", "Exhibition": "Exhibition", "ShowEvent": "Show",
              "Festival": "Festival", "Market": "Market", "SportsEvent": "Sport",
              "TheaterEvent": "Theatre", "VisualArtsEvent": "Exhibition"}
CHUNK = 65536

def records(stream):
    """Stream the published top-level graph array without loading the 645 MB resource."""
    decoder = json.JSONDecoder()
    buf = stream.read(CHUNK)
    match = re.search(r'"@graph"\s*:\s*\[', buf)
    if not match:
        raise ValueError("JSON-LD graph not found at start of file")
    buf = buf[match.end():].lstrip()
    first = True
    while True:
        if not buf:
            buf = stream.read(CHUNK).lstrip()
        if buf.startswith("]"):
            if (buf[1:] + stream.read(1024)).strip() != "}":
                raise ValueError("Invalid JSON-LD graph ending")
            # Force the gzip stream to reach verified EOF.
            if stream.read(1):
                raise ValueError("Unexpected trailing data")
            return
        if not first:
            if not buf.startswith(","):
                raise ValueError("Malformed array separator")
            buf = buf[1:].lstrip()
            if buf.startswith("]"):
                raise ValueError("Unexpected trailing comma")
        first = False
        while True:
            try:
                row, end = decoder.raw_decode(buf.lstrip())
                buf = buf.lstrip()[end:].lstrip()
                break
            except json.JSONDecodeError:
                next_chunk = stream.read(CHUNK)
                if not next_chunk or len(buf) > 12_000_000:
                    raise ValueError("Truncated or oversized JSON-LD row")
                buf += next_chunk
        if not isinstance(row, dict):
            raise ValueError("Expected graph object")
        yield row

def obj(x):
    return x if isinstance(x, dict) else {}

def text(x):
    if isinstance(x, list):
        x = next((i for i in x if obj(i).get("@language") == "fr"), None)
    if isinstance(x, dict):
        x = x.get("@value")
    return " ".join(x.split()) if isinstance(x, str) else ""

def label_key(v):
    return "".join(c for c in unicodedata.normalize("NFD",v.casefold()) if not unicodedata.combining(c))

def day(x):
    s = text(x)
    try:
        d = date.fromisoformat(s)
        return d if d.isoformat() == s else None
    except ValueError:
        return None

def safe_link(url):
    u = urlsplit(text(url))
    try:
        return u.geturl() if (u.scheme == "https" and u.hostname and "." in u.hostname and
            not u.username and not u.password and not u.port and
            re.fullmatch(r"[a-z0-9.-]+", u.hostname, re.I) and
            re.search(r"\.[a-z]{2,}$",u.hostname,re.I) and
            not re.search(r"[\s\\]",u.geturl())) else ""
    except ValueError:
        return ""

def normalize(row, checked, low_day, high_day):
    start,end,updated = (day(row.get(k)) for k in ("schema:startDate","schema:endDate","lastUpdate"))
    period = obj(row.get("takesPlaceAt"))
    if not start or start != end or not low_day <= start <= high_day or not updated or not checked-timedelta(days=180) <= updated <= checked:
        return None
    if day(period.get("startDate")) != start or day(period.get("endDate")) != end:
        return None
    kinds = row.get("@type")
    category = next((v for k,v in CATEGORIES.items() if isinstance(kinds,list) and k in kinds),None)
    place = obj(row.get("isLocatedAt")); address = obj(place.get("schema:address")); geo = obj(place.get("schema:geo"))
    municipality = obj(address.get("hasAddressCity"))
    district = obj(municipality.get("isPartOfDepartment"))
    region = obj(district.get("isPartOfRegion"))
    # The publisher references already-expanded communes by their INSEE ID.
    # Retain those typed French locality references without requiring inline re-expansion.
    country = obj(region.get("isPartOfCountry")).get("@id")
    if (country and country!="kb:France") or not re.fullmatch(r"kb:(?:[0-9]{2}|2[AB])[0-9]{3}",text(municipality.get("@id"))):
        return None
    city = text(municipality.get("rdfs:label")) or text(address.get("schema:addressLocality"))
    if not city or label_key(city)!=label_key(text(address.get("schema:addressLocality"))):
        return None
    try:
        lat,lng = (float(text(geo.get(k))) for k in ("schema:latitude","schema:longitude"))
    except (ValueError,TypeError):
        return None
    if not all(map(math.isfinite,(lat,lng))) or not (41 <= lat <= 52 and -6 <= lng <= 10):
        return None
    title = text(row.get("rdfs:label"))
    status = text(obj(row.get("schema:eventStatus")).get("@id") or row.get("schema:eventStatus"))
    if not title or re.search(r"\b(?:annul[ée]\w*|report[ée]\w*|cancelled|postponed)\b",title,re.I) or (status and not status.endswith("EventScheduled")):
        return None
    source_id = text(row.get("@id"))
    if not re.fullmatch(r"https://data\.datatourisme\.fr/\d+/[0-9a-f-]{36}",source_id) or not category:
        return None
    creator = obj(row.get("hasBeenCreatedBy"))
    publisher = text(creator.get("schema:legalName"))
    url = safe_link(creator.get("foaf:homepage"))
    street_raw = address.get("schema:streetAddress")
    street = ", ".join(dict.fromkeys(text(x) for x in (street_raw if isinstance(street_raw,list) else [street_raw]) if text(x)))
    if not publisher or not street or not url or len(url)>320:
        return None
    return {"id":source_id.split("/")[-1],"city":city,"lat":round(lat,6),"lng":round(lng,6),
        "title":title[:160],"date":start.isoformat(),"address":street[:180],"category":category,
        "publisher":publisher[:120],"updatedOn":updated.isoformat(),"url":url}

def stage(stream, checked):
    cities = defaultdict(list)
    seen = set()
    accepted = 0
    for raw in records(stream):
        row = normalize(raw, checked, checked, checked+timedelta(days=45))
        if not row:
            continue
        key = (label_key(row["city"]),label_key(row["title"]),row["date"],label_key(row["address"]))
        if key in seen:
            continue
        seen.add(key); accepted += 1
        cities[key[0]].append(row)
    if len(cities) < 10:
        raise ValueError("Export too sparse to replace the snapshot")
    for rows in cities.values():
        rows.sort(key=lambda r:(r["date"],r["title"],r["id"]))
    # Retain wider city coverage before adding more entries for the same city.
    selected = [rows[i] for i in range(12) for _,rows in sorted(cities.items()) if len(rows)>i][:1200]
    return {"source":SOURCE,"license":LICENCE,"country":"FR","zone":"Europe/Paris",
      "checkedOn":checked.isoformat(),"expiresOn":(checked+timedelta(days=30)).isoformat(),
      "eligible":accepted,"events":selected}

if __name__=="__main__":
    p=ArgumentParser(description=__doc__)
    p.add_argument("download",type=Path); p.add_argument("--checked-on",type=date.fromisoformat,required=True)
    p.add_argument("--out",type=Path,required=True)
    args=p.parse_args()
    if args.download.stat().st_size>100_000_000:
        raise ValueError("Compressed export exceeds 100 MB")
    with gzip.open(args.download,"rt",encoding="utf-8") as stream:
        snapshot=stage(stream,args.checked_on)
    result=json.dumps(snapshot,ensure_ascii=False,separators=(",",":"))+"\n"
    if len(result.encode())>600_000:
        raise ValueError("Selected snapshot exceeds 600 KB")
    args.out.write_text(result,encoding="utf-8")
    print(f"Selected {len(snapshot['events'])}/{snapshot['eligible']} rows across {len({r['city'] for r in snapshot['events']})} cities.")
