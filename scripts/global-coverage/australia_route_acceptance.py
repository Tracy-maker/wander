"""Plan national traffic probes or execute bounded, loopback-only verified paths."""
import argparse
from collections import Counter
from datetime import date, datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
from urllib.parse import urlsplit

from probe import check_route, fetch_json, write_json

MODES = ('walk','car','transit')
CAP = 12
CASES = Path(__file__).with_name('australia-route-cases.json')


def plan(day, seed):
    fixture = json.loads(CASES.read_text())
    eligible = fixture['rotation']
    pick = lambda pool: min(pool, key=lambda row: sha256(f'{day}/{seed}/{row[0]}'.encode()).hexdigest())
    selected = [pick([r for r in eligible if r[1] == area and r[2] == kind])
                for area in ('WA','NT','TAS') for kind in ('remote','regional')]
    selected += [pick([r for r in eligible if r[1] in ('VIC','NSW')]),
                 pick([r for r in eligible if r[1] in ('QLD','SA')])]
    rows = fixture['required'] + selected + fixture['crossCity']
    return [{'name':name,'area':area,'category':category,'origin':a,'destination':b,
             'date':day.isoformat(),'local_time':'09:00','modes':['car'] if 'driving' in category else list(MODES)}
            for name,area,category,a,b in rows]


def configured(regions, body):
    def match(r):
        try:
            boundary = r['bounds']
            if body['mode'] not in r['modes']: return False
            if boundary is None: return True
            s,n,w,e = boundary
            return all(s <= lat <= n and w <= lon <= e for lat,lon in (body['origin'],body['destination']))
        except (KeyError,TypeError,ValueError):
            return False
    return sorted(r['id'] for r in regions if match(r))


def run(rows, host=None, budget=0, skip=0):
    if not 0<=budget<=CAP or skip<0:
        raise ValueError('Each batch has at most 12 real requests and a nonnegative offset')
    regions, results, counts, index = None, [], {m:Counter() for m in MODES}, 0
    if host:
        u = urlsplit(host)
        if (u.scheme != 'http' or u.hostname != '127.0.0.1' or not u.port
                or u.username or u.password or u.path not in ('','/') or u.query or u.fragment):
            raise ValueError('This checker accepts only an isolated loopback app; no public or billing-enabled endpoint')
        endpoint = host.rstrip('/')+'/api/route-estimate'
        state, payload = fetch_json(endpoint)
        if state != 'response' or not isinstance(payload.get('regions'),list):
            raise ValueError('Unable to read loopback gateway configuration')
        regions = payload['regions']
    for row in rows:
        entry = {**row,'results':{}}
        for mode in row['modes']:
            tally=counts[mode];tally['planned']+=1
            body = {k: row[k] for k in ('origin','destination','date')}
            body.update(mode=mode,time=row['local_time'])
            match = configured(regions,body) if regions is not None else None
            status='not_attempted'
            if match is not None:
                tally['configuration_checked']+=1
                if not match: status='not_configured'
                else:
                    tally['configured']+=1
                    if skip<=index<skip+budget:
                        tally['attempted']+=1
                        state,payload=fetch_json(endpoint,body)
                        if state=='response':
                            status,_,_=check_route(payload,{'route_mode':mode})
                            if payload.get('status')=='no_verified_route':status='no_verified_route'
                            if status=='scope_checked':
                                route=payload['routes'][0]
                                expected={'WALK'} if mode=='walk' else {'CAR'}
                                if mode!='transit' and any(leg.get('mode') not in expected or leg.get('geometrySource')!='street_network' for leg in route['legs']):
                                    status='unexpected_mode_or_shape'
                                else:
                                    entry['results'][mode]={'metres':sum(leg['distance'] for leg in route['legs']) if all(isinstance(leg.get('distance'),(float,int)) for leg in route['legs']) else None,
                                                             'seconds':route['totalSeconds']}
                                    tally['route_evidence_passed']+=1
                        else:status=state
                        if status!='scope_checked': tally['attempted_not_verified']+=1
                    index+=1
            tally[status]+=1
            entry['results'].setdefault(mode,{}).update(status=status,configured_providers=match,independent_accuracy='not_assessed')
        results.append(entry)
    return {'environment': 'isolated_loopback' if host else 'planned_only','checked_at':datetime.now(timezone.utc).isoformat(),
            'batch':{'offset':skip,'budget':budget},'modes':counts,'cases':results}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--date', required=True,type=date.fromisoformat)
    parser.add_argument('--seed',default='WW-013-au-v1')
    parser.add_argument('--loopback')
    parser.add_argument('--budget',type=int,default=0)
    parser.add_argument('--offset',type=int,default=0)
    parser.add_argument('--out',required=True,type=Path)
    args=parser.parse_args()
    report=run(plan(args.date,args.seed),args.loopback,args.budget,args.offset)
    report['seed']=args.seed
    write_json(args.out,report)
    print(json.dumps(report['modes']))
