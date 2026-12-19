"""Stage bounded, attributed same-day sessions from Taiwan's free MOC JSON."""
from argparse import ArgumentParser
from collections import defaultdict
from datetime import date, timedelta
import json
from pathlib import Path
from urllib.parse import urlsplit
import re

CITIES = {
 "臺北市":"Taipei", "新北市":"New Taipei", "基隆市":"Keelung", "桃園市":"Taoyuan",
 "新竹市":"Hsinchu", "苗栗縣":"Miaoli County", "臺中市":"Taichung", "彰化縣":"Changhua County",
 "南投縣":"Nantou County", "雲林縣":"Yunlin County", "嘉義市":"Chiayi", "臺南市":"Tainan",
 "高雄市":"Kaohsiung", "屏東縣":"Pingtung County", "宜蘭縣":"Yilan County", "花蓮縣":"Hualien County",
 "臺東縣":"Taitung County",
}
CATEGORIES = {"1":"Music","2":"Theatre","3":"Dance","4":"Family","5":"Music","6":"Exhibition","7":"Talk","8":"Film","17":"Music"}
SOURCE = "https://data.gov.tw/en/datasets/6478"
LICENSE = "https://data.gov.tw/en/licenses"
def clean(x):
    return " ".join(x.split()) if isinstance(x,str) else ""

def datestring(s):
    if not re.fullmatch(r"\d{4}/\d{2}/\d{2}",s):
        raise ValueError("Expected a calendar date")
    return date.fromisoformat(s.replace("/","-"))

def event_url(value):
    try:
        u=urlsplit(clean(value))
        if (u.scheme=='https' and not u.username and not u.password and not u.port and u.path not in ('','/') and
            (u.hostname in ('www.opentix.life','opentix.life','ticket.com.tw','www.ticket.com.tw') or (u.hostname or '').endswith('.gov.tw'))):
            return u.geturl()
    except ValueError:
        pass
    return ''

def main(raw,checked,previous=()):
    if not isinstance(raw,list) or not 10 <= len(raw) <= 50_000:
        raise ValueError("Unexpected source row count")
    events = defaultdict(list)
    used = set()
    prior = {(x["title"],x["date"],x["venue"]) for x in previous}
    for row in raw:
        if not isinstance(row,dict):
            continue
        title,uid,cat = clean(row.get("title")),clean(row.get("UID")),CATEGORIES.get(clean(row.get("category")))
        if not title or not cat or not re.fullmatch(r"[0-9a-f]{24}",uid) or re.search(r"[<>]|取消|停辦|延期|cancelled|postponed",title,re.I):
            continue
        if re.search(r"已取消|取消辦理|延期舉辦|暫停辦理",clean(row.get("comment"))):
            continue
        try:
            first,last = (datestring(clean(row.get(key))) for key in ("startDate","endDate"))
        except ValueError:
            continue
        sessions=row.get("showInfo")
        if not isinstance(sessions,list) or len(sessions)>250:
            continue
        for i,s in enumerate(sessions):
            if not isinstance(s,dict):
                continue
            begin,end = clean(s.get("time")),clean(s.get("endTime"))
            if not all(re.fullmatch(r"\d{4}/\d{2}/\d{2} (?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d",v) for v in (begin,end)):
                continue
            addr,venue=clean(s.get("location")).replace("台","臺"),clean(s.get("locationName"))
            if re.search(r"線上|網路|online|zoom|視訊",venue,re.I):
                continue
            loc = addr[:3]
            if not venue or loc not in CITIES:
                continue
            try:
                day,last_day=datestring(begin[:10]),datestring(end[:10])
                lat,lng=(float(clean(str(s.get(key)))) for key in ("latitude","longitude"))
            except (TypeError,ValueError):
                continue
            if not (checked<=day<=checked+timedelta(days=45) and first<=day<=last and day==last_day and begin<end and
                    21.8<=lat<=25.4 and 119.8<=lng<=122.2):
                continue
            digest=(uid,day,round(lat,4),round(lng,4))
            url=event_url(row.get("sourceWebPromote"))
            if not url or digest in used:
                continue
            used.add(digest)
            events[loc].append({"id":f"{uid}-{i}-{day.isoformat()}","city":CITIES[loc],"aliases":[loc,loc.replace("臺","台"), CITIES[loc]+" City"],
                "lat":round(lat,6),"lng":round(lng,6),"date":day.isoformat(),"title":title[:160],"category":cat,
                "address":addr[:160],"venue":venue[:120],"publisher":"Taiwan Ministry of Culture · iCulture","url":url})
    if len(events)<3:
        raise ValueError("Snapshot too sparse to replace previous batch")
    for rows in events.values():
        rows.sort(key=lambda r:((r['title'],r['date'],r['venue']) not in prior,r['date'],r['title'],r['id']))
    selected=[r[i] for i in range(18) for _,r in sorted(events.items()) if len(r)>i]
    return {"source":SOURCE,"license":LICENSE,"country":"TW","zone":"Asia/Taipei","checkedOn":checked.isoformat(),
        "expiresOn":(checked+timedelta(days=30)).isoformat(),"eligible":len(used),"events":selected[:216]}

if __name__=="__main__":
    p=ArgumentParser(description=__doc__);p.add_argument("source",type=Path);p.add_argument("--checked-on",type=date.fromisoformat,required=True);p.add_argument("--out",type=Path,required=True)
    p.add_argument("--previous",type=Path,help="Prior accepted snapshot; revalidated sessions get priority within the same cap")
    a=p.parse_args()
    if a.source.stat().st_size>16_000_000:
        raise ValueError("Source exceeds offline read budget")
    result=main(json.loads(a.source.read_text(encoding="utf-8-sig")),a.checked_on,json.loads(a.previous.read_text(encoding="utf-8"))["events"] if a.previous else ())
    a.out.write_text(json.dumps(result,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    print(f"Staged {len(result['events'])} of {result['eligible']} eligible dated listings across {len({x['city'] for x in result['events']})} city/county areas.")
