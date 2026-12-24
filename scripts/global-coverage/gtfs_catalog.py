#!/usr/bin/env python3
"""Discover static GTFS metadata; stage verified, licensed feeds for shared OTP builds."""
import argparse
from collections import defaultdict
import csv
from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
from io import TextIOWrapper
import json
from math import isfinite
from pathlib import Path
from shutil import copyfile
import re
import subprocess
import sys
from tempfile import NamedTemporaryFile, TemporaryDirectory
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, build_opener, Request
from zoneinfo import ZoneInfo
from zipfile import ZipFile

from gtfs_provenance import FILES, MAX_UNCOMPRESSED, MAX_ZIP, WEEKDAYS
from gtfs_lifecycle import audit as audit_lifecycle, markdown as lifecycle_markdown, parse_instant, read_registry

MAX_CATALOG = 16_000_000
MAX_CANDIDATES = 8  # per journey, not a worldwide feed ceiling
MAX_SERVICE_DAYS = 45
MAX_AGE = timedelta(days=7)
ID = re.compile(r"[a-zA-Z0-9-]{1,90}")


def valid_box(box):
    s, n, w, e = box
    return -90 <= s < n <= 90 and -180 <= w < e <= 180


def contains(box, point):
    s, n, w, e = box
    y, x = point
    return s <= y <= n and w <= x <= e


def discover(path, origin, destination, country=None):
    """Import the Mobility Database V2 CSV for offline discovery only."""
    if path.stat().st_size > MAX_CATALOG:
        raise ValueError("catalogue exceeds byte limit")
    matches = []
    with path.open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            if row.get("data_type", "").strip().lower() != "gtfs" or row.get("status", "").strip().lower() not in ("", "active"):
                continue
            try:
                b = [float(row["location.bounding_box." + x]) for x in ("minimum_latitude","maximum_latitude","minimum_longitude","maximum_longitude")]
                key = row["id"]
            except (ValueError, TypeError, KeyError):
                continue
            source_country=row.get("location.country_code","").strip().upper()
            if country and source_country != country:continue
            if ID.fullmatch(key) and valid_box(b) and contains(b, origin) and contains(b, destination):
                matches.append({"id":key, "provider":row.get("provider",""), "bounds":b,"country":source_country,
                                "official":row.get("is_official","").strip().lower() == "true"})
    def rank(r):
        s,n,w,e=r["bounds"]
        return not r["official"], (n-s)*(e-w), r["id"]
    ranked=sorted(matches,key=rank)
    unique={}
    for r in ranked:unique.setdefault(r["id"],r)
    return list(unique.values())[:MAX_CANDIDATES]


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def checked_entry(entry):
    for key in ("download","authority","license"):
        u = urlsplit(entry[key])
        if u.scheme!="https" or not u.hostname or u.username or u.password or u.query or u.fragment or u.port not in (None,443):
            raise ValueError("a reviewed, unauthenticated HTTPS source is required")
    if (entry.get("license") not in {"https://creativecommons.org/licenses/by/4.0/",
                                     "https://creativecommons.org/publicdomain/zero/1.0/",
                                     "https://www.transperth.wa.gov.au/About/Spatial-Data-Access"}
            or not ID.fullmatch(entry["id"]) or not entry["attribution"].strip()):
        raise ValueError("an explicitly reviewed open license and attribution are required")
    return entry


def inspect_feed(archive, now):
    size = archive.stat().st_size
    if not 0 < size <= MAX_ZIP:
        raise ValueError("archive exceeds compressed byte limit")
    digest = sha256()
    with archive.open("rb") as stream:
        for chunk in iter(lambda:stream.read(1_048_576),b""):
            digest.update(chunk)
    with ZipFile(archive) as z:
        members=z.infolist()
        names=set(z.namelist())
        if (len(members)!=len(names) or len(members)>128 or
                sum(m.file_size for m in members)>MAX_UNCOMPRESSED or
                any("/" in m.filename or "\\" in m.filename or m.flag_bits & 1 for m in members)):
            raise ValueError("unsafe archive layout or size")
        if not FILES <= names or not names.intersection(("calendar.txt","calendar_dates.txt")):
            raise ValueError("not a static GTFS schedule")
        def rows(name):
            if name in names:
                with TextIOWrapper(z.open(name),encoding="utf-8-sig",newline="") as stream:
                    yield from csv.DictReader(stream,skipinitialspace=True)
        zones={ZoneInfo(r["agency_timezone"]).key for r in rows("agency.txt")}
        if len(zones)!=1:
            raise ValueError("one agency time zone is required per build input")
        zone=next(iter(zones))
        today=now.astimezone(ZoneInfo(zone)).date()
        days=[today+timedelta(days=i) for i in range(MAX_SERVICE_DAYS)]
        dates={d.strftime("%Y%m%d"):d.isoformat() for d in days}
        calendar=defaultdict(set)
        trip_services={r["service_id"] for r in rows("trips.txt") if r["trip_id"]}
        for r in rows("calendar.txt"):
            if r["service_id"] in trip_services:
                for d in days:
                    key=d.strftime("%Y%m%d")
                    if r["start_date"] <= key <= r["end_date"] and r[WEEKDAYS[d.weekday()]]=="1":
                        calendar[key].add(r["service_id"])
        for r in rows("calendar_dates.txt"):
            if r["date"] not in dates or r["service_id"] not in trip_services:
                continue
            if r["exception_type"]=="1":
                calendar[r["date"]].add(r["service_id"])
            elif r["exception_type"]=="2":
                calendar[r["date"]].discard(r["service_id"])
        windows=[(r.get("feed_start_date") or "00000000",r.get("feed_end_date") or "99999999") for r in rows("feed_info.txt")]
        served=[value for key,value in dates.items() if calendar[key] and all(start<=key<=end for start,end in windows)]
        lat0, lat1, lon0, lon1 = 90, -90, 180, -180
        for r in rows("stops.txt"):
            if not r["stop_lat"] or not r["stop_lon"]:continue
            y,x=float(r["stop_lat"]),float(r["stop_lon"])
            if isfinite(y) and isfinite(x) and abs(y)<=90 and abs(x)<=180:
                lat0,lat1,lon0,lon1=min(lat0,y),max(lat1,y),min(lon0,x),max(lon1,x)
        box=[lat0,lat1,lon0,lon1]
        if not valid_box(box) or not served:
            raise ValueError("feed lacks usable geographic and near-term scheduled evidence")
    return {"sha256":digest.hexdigest(),"archiveBytes":size,"bounds":box,"timeZone":zone,
            "serviceDates":served,"checkedAt":now.isoformat()}


def refresh(entry, output, local_archive=None, clock=lambda:datetime.now(timezone.utc)):
    """Use only operator-reviewed feed URLs. Preserve the last good index on failure."""
    checked_entry(entry)
    output.mkdir(parents=True,exist_ok=True)
    with NamedTemporaryFile(dir=output,suffix=".zip",delete=False) as f:
        tmp=Path(f.name)
        try:
            if local_archive is None:
                req=Request(entry["download"],headers={"User-Agent":"WanderWhiz-GTFS/1.0"})
                source=build_opener(NoRedirect()).open(req,timeout=30)
            else:
                source=local_archive.open("rb")
            with source:
                total=0
                while buffer:=source.read(1_048_576):
                    total+=len(buffer)
                    if total>MAX_ZIP:raise ValueError("download exceeds byte limit")
                    f.write(buffer)
            f.flush()
            item={k:entry[k] for k in ("id","authority","license","attribution")}
            item.update(inspect_feed(tmp,clock()))
            item["archive"]=entry["id"]+"-"+item["sha256"]+"-gtfs.zip"
            if not local_archive:
                item["source"]="official_https"
            else:
                item["source"]="reviewed_local_snapshot"
            tmp.replace(output/item["archive"])
            with NamedTemporaryFile(dir=output,mode="w",encoding="utf-8",delete=False) as index:
                json.dump(item,index,ensure_ascii=False)
            Path(index.name).replace(output/(entry["id"]+".json"))
            return item
        finally:
            tmp.unlink(missing_ok=True)


def match(output, origin, destination, departure, now):
    """Suggest verified archives for a shared graph build; never promises a route."""
    found=[]
    for file in output.glob("*.json"):
        try:
            r=json.loads(file.read_text())
            checked=datetime.fromisoformat(r["checkedAt"])
            age=now-checked
            archive=output/r["archive"]
            if (not timedelta()<=age<=MAX_AGE or departure.isoformat() not in r["serviceDates"] or
                    not valid_box(r["bounds"]) or not contains(r["bounds"],origin) or not contains(r["bounds"],destination) or
                    not ID.fullmatch(r["id"]) or archive.name!=r["id"]+"-"+r["sha256"]+"-gtfs.zip" or
                    archive.parent!=output or not archive.is_file() or archive.stat().st_size!=r["archiveBytes"]):
                continue
            found.append(r)
        except (ValueError,TypeError,KeyError,OSError):
            continue
    return sorted(found,key=lambda r:r["id"])[:MAX_CANDIDATES]


def stage(output, target, origin, destination, departure, now, prepare):
    """Feed dated selected archives to existing OTP preparation in one batch."""
    matches=match(output,origin,destination,departure,now)
    if not matches:
        raise ValueError("no fresh reviewed feed covers both points on this date")
    if target.exists() and (not target.is_dir() or any(target.iterdir())):
        raise ValueError("use a new or empty graph input directory")
    # Crop to the query bounding box plus a capture buffer, while preserving
    # whole selected trips and transfers in the shared planner's input.
    s,n=sorted((origin[0],destination[0]));w,e=sorted((origin[1],destination[1]))
    if e-w>5 or n-s>5:
        raise ValueError("query exceeds a regional shared-graph build window")
    box=(max(-90,s-.18),min(90,n+.18),max(-180,w-.25),min(180,e+.25))
    with TemporaryDirectory(dir=target.parent) as work:
        raw=Path(work)/"raw"; raw.mkdir()
        graph=Path(work)/"graph"; graph.mkdir()
        for r in matches:
            archive=output/r["archive"]
            with archive.open("rb") as src:
                digest=sha256()
                for chunk in iter(lambda:src.read(1_048_576),b""): digest.update(chunk)
            if digest.hexdigest()!=r["sha256"]:
                raise ValueError("indexed archive no longer matches its verified digest")
            copyfile(archive,raw/(r["id"]+"-gtfs.zip"))
        subprocess.run([sys.executable,str(prepare),str(raw),str(graph),
                        *map(str,box),departure.isoformat()],check=True,timeout=240,stdout=sys.stderr)
        names=sorted(f.name for f in graph.glob("*-gtfs.zip"))
        if not names:raise ValueError("no feed was prepared")
        graph.replace(target)
    return {"status":"otp_input_staged_not_built","date":departure.isoformat(),
            "bounds":box,"graphFiles":names,"feeds":[r["id"] for r in matches]}


def point(value):
    y,x=map(float,value.split(","))
    if not -90<=y<=90 or not -180<=x<=180:raise ValueError("invalid coordinates")
    return y,x


def main():
    p=argparse.ArgumentParser(description=__doc__)
    sub=p.add_subparsers(dest="kind",required=True)
    for key in ("discover","match","stage"):
        s=sub.add_parser(key);s.add_argument("path",type=Path)
        s.add_argument("--origin",required=True,type=point);s.add_argument("--destination",required=True,type=point)
        if key=="discover":s.add_argument("--country", type=str.upper)
        if key in ("match","stage"):s.add_argument("--date",required=True,type=date.fromisoformat)
        if key=="stage":
            s.add_argument("--target",required=True,type=Path)
            s.add_argument("--prepare",type=Path,default=Path(__file__).resolve().parents[2]/"lab/route-engine/regions/prepare_feed.py")
    s=sub.add_parser("refresh");s.add_argument("registry",type=Path);s.add_argument("output",type=Path)
    s.add_argument("--feed",required=True);s.add_argument("--archive",type=Path)
    s=sub.add_parser("lifecycle", help="offline metadata-only source and regional graph expiry review")
    s.add_argument("registry",type=Path)
    s.add_argument("--as-of",type=parse_instant,default=None)
    s.add_argument("--format",choices=("json","markdown"),default="json")
    a=p.parse_args()
    if a.kind=="lifecycle":
        result=audit_lifecycle(read_registry(a.registry),a.as_of or datetime.now(timezone.utc),MAX_AGE.days)
        if a.format=="markdown":
            print(lifecycle_markdown(result));return
    elif a.kind=="discover":result=discover(a.path,a.origin,a.destination,a.country)
    elif a.kind=="match":result=match(a.path,a.origin,a.destination,a.date,datetime.now(timezone.utc))
    elif a.kind=="stage":result=stage(a.path,a.target,a.origin,a.destination,a.date,datetime.now(timezone.utc),a.prepare)
    else:
        entries=json.loads(a.registry.read_text())
        item=next(x for x in entries if x["id"]==a.feed)
        result=refresh(item,a.output,a.archive)
    print(json.dumps(result,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
