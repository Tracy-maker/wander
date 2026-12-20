import json, urllib.request, urllib.error, time, collections, datetime, sys
host='https://wander-liard.vercel.app'
url=host+'/api/route-estimate'
date='2026-12-17'; depart='09:00'
# Public downtown points, roughly 0.7–3 km apart; synthetic trip requests, no personal locations.
cases=[
 ('Tokyo','Japan','Asia',[35.68124,139.76712],[35.68955,139.69171],'control'),
 ('Melbourne','Australia','Oceania',[-37.81827,144.96705],[-37.80765,144.95694],'control'),
 ('Perth','Australia','Oceania',[-31.95246,115.85950],[-31.96522,115.83710],'control'),
 ('Sydney','Australia','Oceania',[-33.88311,151.20646],[-33.86140,151.21082],'gap check'),
 ('Auckland','New Zealand','Oceania',[-36.84401,174.76706],[-36.85614,174.76120],'open-feed candidate'),
 ('Singapore','Singapore','Asia',[1.28800,103.84940],[1.30090,103.84578],'historical gap'),
 ('Helsinki','Finland','Europe',[60.17189,24.94145],[60.16760,24.95200],'open-feed candidate'),
 ('London','United Kingdom','Europe',[51.50802,-0.12750],[51.50085,-0.12470],'gap check'),
 ('Nairobi','Kenya','Africa',[-1.28657,36.81775],[-1.27518,36.81482],'gap check'),
 ('Cape Town','South Africa','Africa',[-33.92105,18.42440],[-33.90820,18.42032],'gap check'),
 ('Québec City','Canada','North America',[46.81391,-71.20800],[46.81014,-71.22160],'historical gap'),
 ('Mexico City','Mexico','North America',[19.43276,-99.13333],[19.43515,-99.14120],'gap check'),
 ('Santiago','Chile','South America',[-33.43718,-70.65050],[-33.44312,-70.64531],'gap check'),
 ('Quito','Ecuador','South America',[-0.22018,-78.51233],[-0.21520,-78.51130],'historical gap'),
]
def call(body=None):
 headers={'Accept':'application/json','User-Agent':'WanderWhiz regional acceptance smoke / 2026-12'}
 if body: headers.update({'Content-Type':'application/json','Origin':host})
 req=urllib.request.Request(url if body else url+'?regions=1',data=json.dumps(body).encode() if body else None,headers=headers)
 try:
  with urllib.request.urlopen(req,timeout=29 if body else 12) as res:return res.status,json.load(res)
 except urllib.error.HTTPError as e:return e.code,{}
 except (urllib.error.URLError,TimeoutError) as e:return None,{'transportError':type(e).__name__}
 except ValueError:return 200,{'transportError':'invalid_json'}
def in_region(points,reg):
 b=reg.get('bounds')
 return b is None or all(b[0]<=y<=b[1] and b[2]<=x<=b[3] for y,x in points)
sc,manifest=call(); assert sc==200 and isinstance(manifest.get('regions'),list), (sc,manifest)
result={'checkedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'endpoint':url,'fixtureVersion':1,'date':date,'localTime':depart,'regions':manifest['regions'],'cities':[]}
for name,country,continent,a,b,kind in cases:
 row={'city':name,'country':country,'continent':continent,'purpose':kind,'origin':a,'destination':b,'modes':{}}
 for m in ('walk','car','transit'):
  listed=[x['id'] for x in manifest['regions'] if m in x['modes'] and in_region((a,b),x)]
  code,payload=call(dict(origin=a,destination=b,date=date,time=depart,mode=m))
  if code!=200 or payload.get('transportError'):status='transport_failure'
  else:status=payload.get('status','invalid_response')
  r=(payload.get('routes') or [{}])[0]
  measure=lambda fields: {k:r[k] for k in fields if k in r and not isinstance(r[k],(dict,list))}
  rec={'http':code,'status':status,'manifestMatches':listed}
  if status=='ok':
   rec.update(region=payload.get('region'),routeCount=len(payload['routes']),reported=measure(('distanceMeters','durationSeconds','distance','duration','mode','source','quality','distanceM','durationSec')),routeFields=sorted(r.keys()))
  row['modes'][m]=rec
  time.sleep(.19)
 result['cities'].append(row)
 with open(sys.argv[1],'w') as f:json.dump(result,f,indent=2,ensure_ascii=False)
 print(name,country,' | '.join(k+':'+v['status'] for k,v in row['modes'].items()),flush=True)
print('TOTALS',dict(collections.Counter(v['status'] for c in result['cities'] for v in c['modes'].values())),flush=True)

