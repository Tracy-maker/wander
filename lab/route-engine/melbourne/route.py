"""Loopback-only WanderWhiz transit pilot client (no production writes)."""
import csv, io, json, os, sys, zipfile
from functools import lru_cache
from pathlib import Path
from datetime import datetime
from urllib.request import Request, build_opener, ProxyHandler
from zoneinfo import ZoneInfo

OPENER = build_opener(ProxyHandler({}))
PROFILE = os.environ.get('WANDER_ROUTE_REGION', 'tokyo')
REGIONS = {'tokyo': ('Asia/Tokyo', (35.55,35.79,139.57,139.85)), 'melbourne': ('Australia/Melbourne', (-38.00,-37.72,144.82,145.11))}
if PROFILE not in REGIONS:
    region_bounds = tuple(json.loads(os.environ['WANDER_ROUTE_BOUNDS']))
    if (len(region_bounds)!=4 or not all(isinstance(v,(float,int)) for v in region_bounds)
        or not (-90<=region_bounds[0]<region_bounds[1]<=90 and -180<=region_bounds[2]<region_bounds[3]<=180)):
        raise ValueError('Invalid routing bounds')
    REGIONS[PROFILE]=(os.environ['WANDER_ROUTE_TIMEZONE'],region_bounds)
timezone, bounds = REGIONS[PROFILE]
OTP_PORT=int(os.environ.get('WANDER_OTP_PORT','18083'))
LOCAL = ZoneInfo(timezone)
min_lat,max_lat,min_lon,max_lon=bounds
QUERY = """query Pilot($from:InputCoordinates!,$to:InputCoordinates!,$date:String!,$time:String!,$modes:[TransportMode!]) {
  plan(from:$from,to:$to,date:$date,time:$time,transportModes:$modes,numItineraries:5,ignoreRealtimeUpdates:true) {
    routingErrors { code }
    itineraries { start end numberOfTransfers walkDistance
      legs { mode start { scheduledTime } end { scheduledTime } distance
        from { name lat lon } to { name lat lon }
        route { shortName longName } trip { gtfsId } legGeometry { points }
      }
    }
  }
}"""
@lru_cache(maxsize=1)
def verified_transit_geometry():
    data=Path(__file__).parent/'data'
    inputs={'BUS': data/'toei-bus-gtfs.zip'} if PROFILE=='tokyo' else {
        'BUS':data/'bus-gtfs.zip','TRAM':data/'tram-gtfs.zip','RAIL':data/'train-gtfs.zip'}
    if PROFILE not in ('melbourne','tokyo'):
        sources=[(None,path) for path in data.glob('*-gtfs.zip')]
    else:
        sources=list(inputs.items())
    supported=set()
    # Legacy pilot images own their fixed bus/tram/rail inputs. Shared
    # graphs must never treat trip IDs as globally unique.
    shared=PROFILE not in ('melbourne','tokyo')
    namespaces={}
    if shared:
        for _,path in sources:
            with zipfile.ZipFile(path) as bundle:
                ids=[]
                if 'feed_info.txt' in bundle.namelist():
                    with bundle.open('feed_info.txt') as f:
                        ids=[r.get('feed_id') for r in csv.DictReader(io.TextIOWrapper(f,encoding='utf-8-sig'))]
                # OTP's legacy single-feed build generated ID "1".
                # Do not guess generated IDs for any shared multi-feed graph.
                if ids==[None] and len(sources)==1:
                    ids=['1']
                if len(ids)==1 and ids[0] and ':' not in ids[0]:
                    namespaces[path]=ids[0]
    for mode,path in sources:
        if not path.exists(): continue
        if shared and (path not in namespaces or list(namespaces.values()).count(namespaces[path])!=1): continue
        with zipfile.ZipFile(path) as bundle:
            if 'shapes.txt' not in bundle.namelist(): continue
            with bundle.open('shapes.txt') as f:
                shape_ids={r['shape_id'] for r in csv.DictReader(io.TextIOWrapper(f,encoding='utf-8-sig'))}
            with bundle.open('trips.txt') as f:
                supported.update((mode,namespaces[path]+':'+r['trip_id'] if shared else r['trip_id']) for r in csv.DictReader(io.TextIOWrapper(f,encoding='utf-8-sig'))
                                 if r.get('shape_id') in shape_ids)
    return frozenset(supported)


@lru_cache(maxsize=2)
def publisher_windows():
    files=list((Path(__file__).parent/'data').glob('*-gtfs.zip'))
    windows=[]
    for path in files:
        with zipfile.ZipFile(path) as archive:
            if 'feed_info.txt' not in archive.namelist(): continue
            with archive.open('feed_info.txt') as f:
                windows.extend((row.get('feed_start_date') or '',row.get('feed_end_date') or '')
                               for row in csv.DictReader(io.TextIOWrapper(f,encoding='utf-8-sig')))
    return tuple(windows)

def date_is_published(day,windows):
    key=day.strftime('%Y%m%d')
    # The engine can plan beyond the feed publisher's reliability guarantee.
    # Calendar records alone do not authorize displaying such a time.
    return all((not start or start<=key) and (not end or key<=end) for start,end in windows)

def recommendation_key(route, mode):
    # Compare the candidates actually found on the walkable street network.
    # Transit includes waiting and transfers; driving uses estimated journey time.
    seconds = route['totalSeconds']
    if mode != 'walk':
        return (seconds,)
    distances = [leg.get('distance') for leg in route['legs']]
    metres = sum(distances) if distances and all(
        isinstance(value, (int, float)) and 0 <= value < float('inf') for value in distances
    ) else float('inf')
    return (metres, seconds)

def plan(start, end, departure, mode='transit', *, query_timeout=6):
    if departure.tzinfo is None or departure.utcoffset() is None:
        raise ValueError('Departure needs an explicit timezone')
    departure = departure.astimezone(LOCAL)
    if mode not in ('transit','walk','car'):
        raise ValueError('Unsupported transport mode')
    if mode=='transit' and not date_is_published(departure.date(),publisher_windows()):
        return {'status':'no_verified_route','reason':'outside_publisher_date_window','routes':[]}
    for lat, lon in (start, end):
        if not (min_lat <= lat <= max_lat and min_lon <= lon <= max_lon):
            return {'status':'not_covered','reason':PROFILE+' pilot only','routes':[]}
    variables={'from':dict(zip(('lat','lon'),start)), 'to':dict(zip(('lat','lon'),end)),
               'date':departure.strftime('%Y-%m-%d'),'time':departure.strftime('%H:%M:%S'),
               'modes':[{'mode':m} for m in {'transit':['WALK','TRANSIT'],'walk':['WALK'],'car':['CAR']}[mode]]}
    request=Request(f'http://127.0.0.1:{OTP_PORT}/otp/gtfs/v1',data=json.dumps({'query':QUERY,'variables':variables}).encode(),
                    headers={'Content-Type':'application/json'})
    with OPENER.open(request,timeout=query_timeout) as res:
        result=json.load(res)
    if result.get('errors'):
        raise RuntimeError(result['errors'])
    p=result['data']['plan']
    routes=[]
    for i in p['itineraries']:
        legs=i['legs']
        modes={leg['mode'] for leg in legs}
        if (mode=='transit' and not modes.intersection({'TRAM','SUBWAY','RAIL','BUS','FERRY','COACH'})) or (mode=='car' and 'CAR' not in modes):
            continue
        start_at,end_at=(datetime.fromisoformat(i[key]) for key in ('start','end'))
        if start_at < departure:
            continue
        elapsed=(end_at-departure).total_seconds()
        if elapsed<=0 or any(not (v.get('legGeometry') or {}).get('points') for v in legs):
            continue
        if PROFILE in REGIONS:
            for leg in legs:
                full_id=(leg.get('trip') or {}).get('gtfsId') or ''
                id_=full_id.partition(':')[2] if PROFILE in ('melbourne','tokyo') else full_id
                leg['geometrySource']='street_network' if leg['mode'] in ('WALK','CAR') else (
                    'operator_shape' if (leg['mode'],id_) in verified_transit_geometry() or (None,id_) in verified_transit_geometry() else 'stop_sequence_only')
        routes.append({'leaveAt':i['start'],'arriveAt':i['end'],'totalSeconds':int(elapsed),
                       'waitBeforeDepartureSeconds':int((start_at-departure).total_seconds()),
                       'transferCount':i['numberOfTransfers'], 'legs':legs})
    routes.sort(key=lambda r: recommendation_key(r, mode))
    return {'status':'ok' if routes else 'no_verified_route','scheduleBased':mode=='transit',
            'realtime':False,'routes':routes,'routingErrors':[e['code'] for e in p['routingErrors']]}
if __name__=='__main__':
    mode, when, a, b=sys.argv[1:]
    print(json.dumps(plan(tuple(map(float,a.split(','))),tuple(map(float,b.split(','))),datetime.fromisoformat(when),mode),ensure_ascii=False,indent=2))
