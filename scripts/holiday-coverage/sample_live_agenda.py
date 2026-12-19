#!/usr/bin/env python3
"""Weekly seedable stratification + known positives; production read-only, never changes data."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
import hashlib
import json
import re
import unicodedata
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, Request

ORIGIN = "https://wander-liard.vercel.app"
# Name, country, point, IANA zone, grouping; primary-source claims below are separate.
CITIES = (
    ("Tallinn", "EE", 59.437,24.754,"Europe/Tallinn","Europe"),
    ("Tartu", "EE",58.378,26.728,"Europe/Tallinn","Europe"),
    ("Valencia","ES",39.47,-0.38,"Europe/Madrid","Europe"),
    ("Fukuoka","JP",33.59,130.40,"Asia/Tokyo","Asia"),
    ("Thimphu","BT",27.4728,89.6393,"Asia/Thimphu","Asia"),
    ("Kupang","ID",-10.1772,123.6070,"Asia/Makassar","Asia"),
    ("Accra","GH",5.56,-0.205,"Africa/Accra","Africa"),
    ("Tunis","TN",36.81,10.18,"Africa/Tunis","Africa"),
    ("Dakar","SN",14.7167,-17.4677,"Africa/Dakar","Africa"),
    ("Hobart","AU",-42.88,147.32,"Australia/Hobart","Oceania"),
    ("Dunedin","NZ",-45.87,170.50,"Pacific/Auckland","Oceania"),
    ("Suva","FJ",-18.125,178.450,"Pacific/Fiji","Oceania"),
    ("Oaxaca","MX",17.07,-96.72,"America/Mexico_City","Americas"),
    ("Córdoba","AR",-31.420,-64.189,"America/Argentina/Cordoba","Americas"),
    ("Halifax","CA",44.6488,-63.5752,"America/Halifax","Americas"),
)
# Confirmed positives test the product, not the external site. Rotate new examples as evidence arrives.
# Entries expire at the end of the month they validate; never assume an event recurs next year.
KNOWN = (
 ("Tallinn","holiday","2026-12-24","Christmas Eve","https://www.eesti.ee/en/artikkel/republic-of-estonia/republic-of-estonia/national-public-and-school-holidays"),
 ("Tallinn","event","2026-12-20","Tallinna Jõuluturg","https://web.visittallinn.ee/eng/visitor/christmas"),
 ("Tartu","event","2026-12-20","Tartu jõululinn","https://tartukorraldab.ee/joululinn/uldinfo/"),
 ("Accra","holiday","2026-12-04","Farmers' Day","https://www.mint.gov.gh/public/media/press-releases/declaration-of-friday-4th-december-2026-as-a-statutory-public-holiday"),
 ("Thimphu","holiday","2026-12-17","National Day","https://www.moha.gov.bt/wp-content/uploads/2025/11/calender-2026.pdf#page=4"),
 ("Kupang","event","2026-12-18","Pameran Digital Pembangunan dan Festival UMKM","https://distankp.nttprov.go.id/dinas-pertanian-pamerkan-deroma/"),
)

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *_args, **_kwargs):
        return None

def selection(today):
    first=today.replace(day=1)
    last=(first.replace(day=28)+timedelta(days=4)).replace(day=1)-timedelta(days=1)
    active=[r for r in KNOWN if first.isoformat()<=r[2]<=last.isoformat()]
    week=today.isocalendar()
    seed=f"{week.year}-W{week.week}"
    chosen={r[0]:r for r in CITIES if r[0] in {a[0] for a in active}}
    for region in sorted({r[-1] for r in CITIES}):
        rows=[r for r in CITIES if r[-1]==region and r[0] not in chosen]
        if rows:
            selected=min(rows,key=lambda r:hashlib.sha256(f"{seed}|{r[0]}|{r[1]}".encode()).digest())
            chosen[selected[0]]=selected
    return seed,first,last,[chosen[k] for k in sorted(chosen)],active

def normalized(value):
    return " ".join(re.findall(r"\w+",unicodedata.normalize("NFKC",value).casefold()))

def matches(claim,payload):
    _,kind,day,title,_=claim
    if kind=="holiday":
        return any(row.get("day")==day and normalized(row.get("name",""))==normalized(title) for row in payload["holidays"])
    def on_day(row):
        start = str(row.get("start") or "")[:10]
        end = str(row.get("end") or start)[:10]
        dates = row.get("listedDates")
        return start <= day <= end and (day in dates if isinstance(dates, list) and dates else True)

    return any(on_day(row) and normalized(row.get("title",""))==normalized(title)
               for row in payload["events"])

def usable_event(row, first, last):
    """Screen UI rows for required evidence; this is not factual verification."""
    def field(name):
        value=row.get(name)
        return value.strip() if isinstance(value,str) else ""
    def day(value):
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}",value):
            raise ValueError("Expected local ISO date")
        return date.fromisoformat(value)
    try:
        start,end=day(field("start")),day(field("end") or field("start"))
        coords=(row.get("latitude"),row.get("longitude"))
        point=all(type(v) in (int,float) and -bound<=v<=bound for v,bound in zip(coords,(90,180)))
        url=urlsplit(field("url"))
        if (not field("id") or not field("title") or not field("source") or not (field("venue") or point)
                or url.scheme!="https" or not url.hostname or url.username or url.password
                or not start<=end or end<first or start>last):
            return False
        days=row.get("listedDates",[])
        if not isinstance(days,list):
            return False
        listed=[day(value) for value in days]
        return not listed or all(start<=value<=end for value in listed) and any(first<=value<=last for value in listed)
    except (ValueError,TypeError):
        return False

def evidence_metrics(rows, examples):
    valid=[r for r in rows if r["availability"]!="unavailable"]
    return {
      "live_response":{"returned_usable_payload":len(valid),"attempted":len(rows),
                       "partial":sum(r["availability"]=="partial" for r in valid),
                       "includes_stale_data":sum(r.get("stale",False) for r in valid)},
      "event_coverage":{"cities_with_structurally_valid_listings":sum(r.get("usable_event_rows",0)>0 for r in valid),
                        "responded_cities":len(valid),"sampled_cities":len(rows),
                        "not_assessed":len(rows)-len(valid)},
      "official_positive_check":{kind:{
       "applicable":sum(c[1]==kind for c in examples),
       "assessed":sum(e["kind"]==kind for r in valid for e in r.get("verified_examples",[])),
       "matched":sum(e["kind"]==kind and e["result"]=="found" for r in valid for e in r.get("verified_examples",[]))
      } for kind in ("event","holiday")},
    }

def probe(row,first,last,claims):
    city,country,lat,lng,zone,region=row
    info={"city":city,"country":country,"region":region}
    q=urlencode(dict(city=city,country=country,lat=lat,lng=lng,zone=zone,**{"from":str(first),"to":str(last)}))
    try:
        request=Request(ORIGIN+"/api/events?"+q,headers={"Accept":"application/json","User-Agent":"WanderWhiz-coverage-audit/1.0"})
        with build_opener(NoRedirect()).open(request,timeout=22) as res:
            body=res.read(2_000_001)
        if len(body)>2_000_000:
            raise ValueError("body cap")
        d=json.loads(body)
        for key in ("sources","events","holidays"):
            if not isinstance(d.get(key),list):
                raise ValueError("unexpected response")
        if not all(isinstance(r,dict) for r in d["events"]+d["holidays"]):
            raise ValueError("unexpected records")
        info.update(availability="partial" if d.get("partial") else "responded",sources=d["sources"],
                    event_rows=len(d["events"]),holiday_rows=len(d["holidays"]),
                    usable_event_rows=sum(usable_event(item,first,last) for item in d["events"]),
                    stale=d.get("stale") is True)
        for claim in claims:
            _,kind,day,title,url=claim
            info.setdefault("verified_examples",[]).append(dict(kind=kind,date=day,title=title,official_url=url,
                result="found" if matches(claim,d) else "not_returned_partial" if d.get("partial") else "not_returned"))
    except (OSError,ValueError,KeyError,TypeError):
        info={"city":city,"country":country,"region":region,"availability":"unavailable"}
    return info

def report(today):
    week,first,last,cities,examples=selection(today)
    with ThreadPoolExecutor(max_workers=3) as ex:
        rows=list(ex.map(lambda city:probe(city,first,last,[e for e in examples if city[0]==e[0]]),cities))
    results=[e["result"] for r in rows for e in r.get("verified_examples",[])]
    return {"scope":"production weekly stratified spot-check, not a completeness estimate",
            "week":week,"from":str(first),"to":str(last),"rows":rows,
            "evidence":evidence_metrics(rows,examples),
            "summary":{"sampled":len(rows),"event_nonempty":sum(r.get("event_rows",0)>0 for r in rows),
                "holiday_nonempty":sum(r.get("holiday_rows",0)>0 for r in rows),
                "unavailable":sum(r["availability"]=="unavailable" for r in rows),
                "verified_examples_applicable":len(examples),
                "verified_examples_tested":len(results),"verified_examples_missing":results.count("not_returned"),
                "verified_examples_missing_on_partial_source":results.count("not_returned_partial")}}

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output",required=True,type=Path)
    p.add_argument("--date",type=date.fromisoformat,default=date.today())
    args=p.parse_args()
    args.output.write_text(json.dumps(report(args.date),ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
