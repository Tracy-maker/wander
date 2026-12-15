"""Normalize a reviewed ODbL OpenStreetMap food area export; does not fetch or publish."""
import argparse
import json
import math
import re
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit

ID = re.compile(r"^([nwr]|node|way|relation)[/:]?([1-9]\d*)$")
TYPES = {"n":"node","w":"way","r":"relation","node":"node","way":"way","relation":"relation"}
KINDS = {"restaurant", "cafe", "fast_food", "food_court"}


def pairs(value):
    if not isinstance(value, list):
        return
    if len(value) >= 2 and all(isinstance(v, (int, float)) for v in value[:2]):
        lon, lat = value[:2]
        if math.isfinite(lat) and math.isfinite(lon):
            yield lon, lat
    else:
        for child in value:
            yield from pairs(child)


def normalize(stream, bounds, checked_at, source):
    parts = urlsplit(source)
    if parts.scheme != 'https' or not parts.hostname or parts.username or parts.password:
        raise ValueError('Source requires a public HTTPS URL')
    if not datetime.fromisoformat(checked_at.replace('Z','+00:00')).tzinfo:
        raise ValueError('Snapshot time must be timezone-aware')
    south, west, north, east = bounds
    if not (-90 <= south < north <= 90 and -180 <= west < east <= 180):
        raise ValueError('Invalid coverage bounds')
    stores = {}
    for line in stream:
        feature = json.loads(line.lstrip('\x1e'))
        p = feature.get('properties') or {}
        kind, name = p.get('amenity'), str(p.get('name') or '').strip()
        match = ID.fullmatch(str(feature.get('id','')))
        if not match or kind not in KINDS or not name or p.get('access') in ('private','no'):
            continue
        if any(p.get(key) in ('yes','restaurant','cafe') for key in ('disused','abandoned','construction')):
            continue
        samples = list(pairs((feature.get('geometry') or {}).get('coordinates')))
        if not samples:
            continue
        lon = (min(v[0] for v in samples) + max(v[0] for v in samples)) / 2
        lat = (min(v[1] for v in samples) + max(v[1] for v in samples)) / 2
        if not (south <= lat <= north and west <= lon <= east):
            continue
        kind_id = TYPES[match[1]]+'/'+match[2]
        item={"id":kind_id,"name":name[:130],"latitude":round(lat,6),"longitude":round(lon,6),
              "kind":kind,"rating":None,"website":"https://www.openstreetmap.org/"+kind_id,
              "source":"OpenStreetMap · map snapshot"}
        cuisine=[label.strip()[:45] for label in str(p.get('cuisine') or '').split(';') if label.strip()]
        if cuisine:
            item['cuisine']=[{'name':label} for label in cuisine[:10]]
        stores[kind_id]=item
    return {"bounds":bounds,"checkedAt":checked_at,"sourceUrl":source,"places":[stores[key] for key in sorted(stores)]}


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--bounds',type=float,nargs=4,required=True)
    parser.add_argument('--checked-at',required=True)
    parser.add_argument('--source',required=True)
    args=parser.parse_args()
    with args.input.open(encoding='utf-8') as stream:
        row=normalize(stream,args.bounds,args.checked_at,args.source)
    if not row['places']:
        raise SystemExit('No mapped food places after validation; previous snapshot unchanged')
    args.output.write_text(json.dumps([row],ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
    print(f"Prepared {len(row['places'])} mapped food places from {row['checkedAt']}")
