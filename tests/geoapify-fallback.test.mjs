import test from 'node:test';
import assert from 'node:assert/strict';
import {fixturePolyline} from './fixtures/route-geometry.mjs';
import {resolveRoute,routeCoverage,validRouteRequest} from '../server/route-estimate.mjs';

const withGeo={
 VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'quality/unified-remediation',
 GEOAPIFY_API_KEY:'synthetic-key-not-real',
 GEOAPIFY_PREVIEW_ROUTING_ENABLED:'true',
 GEOAPIFY_FREE_ACCOUNT_CONFIRMED:'true',GEOAPIFY_PILOT_RECONCILED:'true',
 GEOAPIFY_QUOTA_EXCLUSIVE_ACCOUNT:'true',GEOAPIFY_QUOTA_ACCOUNT:'preview-qa',
 GEOAPIFY_QUOTA_REDIS_URL:'https://ledger.upstash.io/',
 GEOAPIFY_QUOTA_REDIS_TOKEN:'synthetic-redis-secret',
};
const car={origin:[-33.87,151.20],destination:[-33.88,151.21],mode:'car',date:'2027-01-02',time:'09:00'};
const local={
 ROUTE_ESTIMATE_REGIONS:JSON.stringify([{id:'local-route',bounds:[-35,-32,150,152],modes:['car','walk','transit'],urlEnv:'ROUTE_ESTIMATE_LOCAL_URL'}]),
 ROUTE_ESTIMATE_LOCAL_URL:'https://regional.example',ROUTE_ESTIMATE_TOKEN:'test-local-only',
};
const localRoute={status:'ok',coverage:'network',routes:[{totalSeconds:400,legs:[
 {mode:'CAR',distance:900,geometrySource:'street_network',legGeometry:{points:fixturePolyline([car.origin,car.destination])}}
]}]};
const unique=(minute,extra={})=>({...car,time:'09:'+String(minute).padStart(2,'0'),...extra});
function setup({localResponse,quota=1,upstream,status=200,distances}={}){
 const ledger=[],requests=[],regional=[];
 const fetcher=async (url,init)=>{
  const target=new URL(url);
  if(target.hostname==='ledger.upstash.io'){
   const args=JSON.parse(init.body);
   ledger.push({action:args[6],credits:args[8],fingerprint:args[5],risk:args[18],kind:args[19],account:args[3],limit:args[9],conservativeLimit:args[14]});
   assert.ok(!init.body.includes('synthetic-key-not-real'));
   return Response.json({result:args[6]==='settle-pause'&&quota===1?4:args[6]==='settle-uncertain'&&quota===1?(args[19]==='route-rejected'?6:5):quota});
  }
  if(target.hostname==='regional.example'){
   regional.push(JSON.parse(init.body));
   if(localResponse instanceof Error)throw localResponse;
   const body=JSON.parse(init.body);
   return Response.json(localResponse??{...localRoute,routes:[{...localRoute.routes[0],legs:[{...localRoute.routes[0].legs[0],mode:body.mode==='walk'?'WALK':'CAR',legGeometry:{points:fixturePolyline([body.origin,body.destination])}}]}]});
  }
  assert.equal(target.origin,'https://api.geoapify.com');
  assert.equal(target.searchParams.get('apiKey'),withGeo.GEOAPIFY_API_KEY);
  assert.equal(init.method,'GET');
  requests.push(Object.fromEntries([...target.searchParams].filter(([k])=>k!=='apiKey')));
  if(upstream)return await upstream();
  if(status!==200)return Response.json({message:'unavailable'}, {status});
  const stops=target.searchParams.get('waypoints').split('|').map(p=>p.split(',').map(Number).reverse());
  const legs=stops.slice(1).map((end,i)=>({distance:distances?.[i]??1200,time:180,points:[stops[i],end]}));
  return Response.json({type:'FeatureCollection',features:[{type:'Feature',
   properties:{mode:target.searchParams.get('mode'),distance_units:'meters',distance:legs.reduce((a,b)=>a+b.distance,0),time:legs.length*180,legs:legs.map(({distance,time})=>({distance,time}))},
   geometry:{type:'MultiLineString',coordinates:legs.map(({points})=>points)}
  }]});
 };
 return {ledger,regional,requests,fetcher};
}

test('native fallback does not advertise geography, is disabled in unapproved environments and never uses a key by itself',async()=>{
 const metadata=routeCoverage(withGeo);
 assert.deepEqual(metadata.regions,[]);
 assert.deepEqual(metadata.geoapifyFallback,{maxWaypoints:10});
 assert.doesNotMatch(JSON.stringify(metadata),/synthetic|ledger|upstash/);
 for(const env of [{GEOAPIFY_API_KEY:'test-key'},{...withGeo,VERCEL_ENV:'production'},
  {...withGeo,VERCEL_GIT_COMMIT_REF:'main'},{...withGeo,GEOAPIFY_QUOTA_REDIS_TOKEN:''},
  {...withGeo,GEOAPIFY_FREE_ACCOUNT_CONFIRMED:''}]){
  assert.equal(routeCoverage(env).geoapifyFallback,undefined);
  assert.equal((await resolveRoute(car,'scope-test',env,()=>assert.fail('unapproved native call'))).status,'not_covered');
 }
 const transit={...car,mode:'transit'};
 assert.equal((await resolveRoute(transit,'transit-native',withGeo,()=>assert.fail('transit never goes to Geoapify'))).status,'not_covered');
 assert.equal(validRouteRequest({...transit,waypoints:[car.origin]}),false);
 assert.equal(validRouteRequest({...car,waypoints:Array(9).fill(car.origin)}),false);
 assert.equal(validRouteRequest({...car,waypoints:[[155,0]]}),false);
});

test('retains a valid regional route without reserving provider credits',async()=>{
 const h=setup();
 assert.equal((await resolveRoute(unique(1),'local-primary',{...withGeo,...local},h.fetcher)).region,'local-route');
 assert.equal(h.regional.length,1);
 assert.equal(h.ledger.length,0);
 assert.equal(h.requests.length,0);
});

test('native backup serves explicit gaps, malformed local routes and regional outages',async()=>{
 const bad=structuredClone(localRoute);
 bad.routes[0].legs[0].legGeometry.points='!invalid';
 for(const [i,localResponse] of [{status:'no_verified_route',routes:[]},{status:'ok',routes:[]},new Error('regional timeout'),bad].entries()){
  const h=setup({localResponse});
  const result=await resolveRoute(unique(2+i),'outage-'+i,{...withGeo,...local},h.fetcher);
  assert.equal(result.region,'geoapify');
  assert.equal(result.routes[0].totalSeconds,180);
  assert.deepEqual(h.ledger.map(x=>[x.action,x.credits]),[['reserve',2],['settle',1]]);
  assert.doesNotMatch(JSON.stringify(result),/synthetic|apiKey|upstreamStatus|Credits/);
 }
});

test('one native ordered multi-stop request returns verified legs and accounts for 500 km bands',async()=>{
 const mid=[-32.92,151.77];
 const input=unique(5,{waypoints:[mid]});
 const h=setup({distances:[480000,230000]});
 const result=await resolveRoute(input,'three-stops',withGeo,h.fetcher);
 assert.equal(result.region,'geoapify');
 assert.equal(result.routes[0].legs.length,2);
 assert.equal(result.routes[0].totalDistanceMeters,710000);
 assert.equal(h.requests.length,1);
 assert.equal(h.requests[0].waypoints,'-33.87,151.2|-32.92,151.77|-33.88,151.21');
 assert.deepEqual(h.ledger.map(x=>[x.action,x.credits]),[['reserve',5],['settle',3]]);
});

test('multi-stop regional hits stay regional and preserve the user order',async()=>{
 const mid=[-33.9,151.19];
 const h=setup();
 const result=await resolveRoute(unique(8,{waypoints:[mid]}),'multi-local',{...withGeo,...local},h.fetcher);
 assert.equal(result.region,'local-route');
 assert.equal(result.routes[0].legs.length,2);
 assert.deepEqual(h.regional.map(x=>[x.origin,x.destination]),[[car.origin,mid],[mid,car.destination]]);
 assert.equal(h.ledger.length,0);
});

test('budget denial, provider 429, unknown outcomes and unexpected billed distance do not publish a route',async()=>{
 for(const [i,setupArgs,expected] of [
  [12,{quota:0},['reserve']],
  [13,{status:429},['reserve','settle-uncertain']],
  [14,{upstream:()=>{throw Error('never reflected');}},['reserve','settle-uncertain']],
  [15,{distances:[1000010]},['reserve','settle-pause']],
 ]){
  const h=setup(setupArgs);
  const result=await resolveRoute(unique(i),'fail-'+i,withGeo,h.fetcher);
  assert.deepEqual(result.routes,[]);
  assert.deepEqual(h.ledger.map(x=>x.action),expected);
  if(i===12)assert.equal(h.requests.length,0);
  if(i===13||i===14){assert.equal(h.ledger.at(-1).credits,52);assert.equal(h.ledger.at(-1).kind,'temporary');assert.equal(h.requests.length,1);}
  if(i===15)assert.equal(h.ledger.at(-1).credits,3,'records durable overrun signal');
 }
});

test('concurrent exact route checks and immediate successful repeat use one reserved native response',async()=>{
 const h=setup();
 const input=unique(16,{mode:'walk'});
 const [a,b]=await Promise.all([
  resolveRoute(input,'repeat-a',withGeo,h.fetcher),
  resolveRoute({...input,personal:'must not reach vendor'},'repeat-b',withGeo,h.fetcher),
 ]);
 const c=await resolveRoute(input,'repeat-c',withGeo,h.fetcher);
 assert.equal(a.region,'geoapify');
 assert.deepEqual(a,b);
 assert.deepEqual(a,c);
 assert.equal(h.requests.length,1);
 assert.deepEqual(h.ledger.map(x=>x.action),['reserve','settle']);
 assert.ok(h.ledger.every(x=>/:[a-f0-9]{64}$/.test(x.fingerprint)));
});

test('daily credit notice only follows the explicit shared ledger denial',async()=>{
 for(const [minute,waypoints] of [[20,undefined],[21,[[-33.9,151.19]]]]){
  const h=setup({quota:3});
  const input=unique(minute,waypoints?{waypoints}:{});
  assert.deepEqual(await resolveRoute(input,`quota-stop-${minute}`,withGeo,h.fetcher),{status:'unavailable',routes:[],notice:'geoapify_daily_limit'});
  assert.deepEqual(h.ledger.map(x=>x.action),['reserve']);
  assert.equal(h.requests.length,0);
 }
 const ordinary=setup({quota:0});
 assert.deepEqual(await resolveRoute(unique(22),'quota-unknown',withGeo,ordinary.fetcher),{status:'unavailable',routes:[]});
 const regional=setup({quota:3});
 assert.equal((await resolveRoute(unique(23),'quota-regional',{...withGeo,...local},regional.fetcher)).region,'local-route');
 assert.equal(regional.ledger.length,0);
});

test('Production fallback is off by default and cannot reuse a Preview approval, wrong build, or separate ledger',async()=>{
 const sha='c'.repeat(40);
 const env={...withGeo,VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main',VERCEL_GIT_COMMIT_SHA:sha,
  GEOAPIFY_PREVIEW_ROUTING_ENABLED:'false',GEOAPIFY_PILOT_RECONCILED:'false',GEOAPIFY_QUOTA_ACCOUNT:'wanderwhiz-quota',
  GEOAPIFY_PRODUCTION_ROUTING_ENABLED:'true',GEOAPIFY_PRODUCTION_RELEASE_SHA:sha,
  GEOAPIFY_PRODUCTION_LEDGER_VERIFIED:'true',GEOAPIFY_PRODUCTION_SHARED_LEDGER_ORIGIN:'https://ledger.upstash.io'};
 for(const patch of [
  {GEOAPIFY_PRODUCTION_ROUTING_ENABLED:undefined},{GEOAPIFY_PRODUCTION_LEDGER_VERIFIED:undefined},
  {GEOAPIFY_PRODUCTION_RELEASE_SHA:undefined},{VERCEL_GIT_COMMIT_SHA:'d'.repeat(40)},
  {VERCEL_GIT_COMMIT_REF:'quality/unified-remediation'},{VERCEL_ENV:'development'},
  {GEOAPIFY_QUOTA_ACCOUNT:'independent-budget'},{GEOAPIFY_QUOTA_REDIS_URL:undefined},
  {GEOAPIFY_QUOTA_REDIS_URL:'https://different.upstash.io/'},{GEOAPIFY_PRODUCTION_SHARED_LEDGER_ORIGIN:undefined},
  {GEOAPIFY_QUOTA_EXCLUSIVE_ACCOUNT:'false'},{GEOAPIFY_FREE_ACCOUNT_CONFIRMED:'false'},
  {GEOAPIFY_PREVIEW_PILOT_ENABLED:'true'},{GEOAPIFY_PREVIEW_ROUTING_ENABLED:'true'},
 ]){
  const denied={...env,...patch};
  const explicitlyEnabled=denied.VERCEL_ENV==='production'&&denied.GEOAPIFY_PRODUCTION_ROUTING_ENABLED==='true';
  assert.equal(routeCoverage(denied).geoapifyFallback,undefined);
  assert.equal(routeCoverage(denied).roadFallbackUnavailable,explicitlyEnabled?true:undefined);
  assert.deepEqual(await resolveRoute(unique(51),'unapproved-prod',denied,()=>assert.fail('No external requests without a verified release')),
   explicitlyEnabled?{status:'unavailable',routes:[],notice:'route_service_configuration'}:{status:'not_covered',routes:[]});
  assert.equal((await resolveRoute(unique(51,{mode:'transit'}),'unapproved-prod-transit',denied,()=>assert.fail('Road backup cannot serve transit'))).status,'not_covered');
  assert.doesNotMatch(JSON.stringify(routeCoverage(denied)),/synthetic|ledger|upstash/);

 }
 const regional=setup();
 assert.equal((await resolveRoute(unique(52),'prod-existing-network',{...env,...local,GEOAPIFY_PRODUCTION_ROUTING_ENABLED:'false'},regional.fetcher)).region,'local-route');
 assert.equal(regional.requests.length,0);
 const misconfigured={...env,...local,GEOAPIFY_PRODUCTION_RELEASE_SHA:'d'.repeat(40)};
 const verified=setup();
 assert.equal((await resolveRoute(unique(52),'prod-config-gap-local',misconfigured,verified.fetcher)).region,'local-route');
 assert.equal(verified.ledger.length,0);
 const missingRoute=setup({localResponse:{status:'no_verified_route',routes:[]}});
 assert.deepEqual(await resolveRoute(unique(52),'prod-config-gap-local-no-route',misconfigured,missingRoute.fetcher),
  {status:'unavailable',routes:[],notice:'route_service_configuration'});
 const partial=setup();
 const mixed=unique(52,{waypoints:[[-33.91,151.23]],destination:[-36,151.2]});
 const mixedResult=await resolveRoute(mixed,'prod-config-gap-partial',misconfigured,partial.fetcher);
 assert.equal(mixedResult.status,'partial');
 assert.equal(mixedResult.notice,'route_service_configuration');
 assert.equal(mixedResult.segments[0].status,'ok');
 assert.equal(partial.requests.length,0);
 assert.deepEqual(routeCoverage(env).geoapifyFallback,{maxWaypoints:10});
 const locked=setup({quota:0});
 assert.equal((await resolveRoute(unique(53),'prod-paused-ledger',env,locked.fetcher)).status,'unavailable');
 assert.equal(locked.requests.length,0);
 const enabled=setup();
 assert.equal((await resolveRoute(unique(54),'prod-approved-fixture',env,enabled.fetcher)).region,'geoapify');
 assert.deepEqual(enabled.ledger.map(x=>x.action),['reserve','settle']);
});

test('transit fallback is preview opt-in, regional timetable first, shared ledger before provider',async()=>{
 const env={...withGeo,GEOAPIFY_PREVIEW_TRANSIT_ENABLED:'true'};
 assert.deepEqual(routeCoverage(env).geoapifyFallback,{maxWaypoints:10,transit:true});
 const input=unique(55,{mode:'transit'});
 const trusted={status:'ok',routes:[{totalSeconds:800,legs:[{mode:'RAIL'}]}]};
 const primary=setup({localResponse:trusted});
 assert.equal((await resolveRoute(input,'transit-primary',{...env,...local},primary.fetcher)).region,'local-route');
 assert.equal(primary.ledger.length,0);
 const denied=setup({quota:3});
 const no=await resolveRoute(input,'transit-shared-limit',env,denied.fetcher);
 assert.equal(no.notice,'geoapify_daily_limit');assert.equal(denied.requests.length,0);
 const h=setup({upstream:()=>Response.json({type:'FeatureCollection',features:[{type:'Feature',
  properties:{mode:'transit',distance_units:'meters',distance:1200,time:360,legs:[{distance:1200,time:360,steps:[{from_index:0,to_index:1,instruction:{type:'Transit',text:'Take the train'}}]}]},
  geometry:{type:'MultiLineString',coordinates:[[[151.20,-33.87],[151.21,-33.88]]]},
 }]})});
 const actual=await resolveRoute(input,'transit-fallback-enabled',env,h.fetcher);
 assert.equal(actual.region,'geoapify');assert.equal(actual.scheduleBased,false);
 assert.equal(actual.routes[0].arriveAt,undefined);
 assert.deepEqual(h.ledger.map(x=>[x.action,x.credits]),[['reserve',2],['settle',2]]);
 assert.equal(h.requests[0].mode,'transit');
});

test('a billed transit coverage gap retains the full conservative debit and caches no route without pausing road routing',async()=>{
 const env={...withGeo,GEOAPIFY_PREVIEW_TRANSIT_ENABLED:'true'};
 const input=unique(56,{mode:'transit',destination:[-33.881,151.211]});
 // Valid metering but no boarding evidence: a normal coverage gap.
 const h=setup();
 const result=await resolveRoute(input,'transit-known-gap',env,h.fetcher);
 assert.equal(result.status,'no_verified_route');
 assert.deepEqual(result.routes,[]);
 assert.deepEqual(h.ledger.map(x=>[x.action,x.credits]),[['reserve',2],['settle',2]]);
 await resolveRoute({...input,time:'09:57'},'transit-known-gap-repeat',env,h.fetcher);
 assert.equal(h.requests.length,1,'date-independent negative response is briefly cached');
 const bad=setup({status:429});
 await resolveRoute({...input,destination:[-33.89,151.21]},'transit-unknown-debit',env,bad.fetcher);
 assert.deepEqual(bad.ledger.map(x=>x.action),['reserve','suspend'],'unknown actual charge must still pause');
});

test('exact separately approved design preview shares account ledger; other branches, pilot and transit remain closed',async()=>{
 const env={...withGeo,VERCEL_GIT_COMMIT_REF:'design/natural-travelers',
  GEOAPIFY_APPROVED_PREVIEW_REF:'design/natural-travelers',GEOAPIFY_PREVIEW_LEDGER_VERIFIED:'true',
  GEOAPIFY_PREVIEW_SHARED_LEDGER_ORIGIN:'https://ledger.upstash.io',GEOAPIFY_QUOTA_ACCOUNT:'wanderwhiz-quota'};
 for(const patch of [
  {VERCEL_GIT_COMMIT_REF:'design/other'},{VERCEL_ENV:'development'},
  {GEOAPIFY_APPROVED_PREVIEW_REF:undefined},{GEOAPIFY_APPROVED_PREVIEW_REF:'quality/unified-remediation'},
  {GEOAPIFY_PREVIEW_LEDGER_VERIFIED:'false'},{GEOAPIFY_QUOTA_ACCOUNT:'preview-qa'},
  {GEOAPIFY_PREVIEW_SHARED_LEDGER_ORIGIN:undefined},{GEOAPIFY_QUOTA_REDIS_URL:'https://other.upstash.io/'},
  {GEOAPIFY_FREE_ACCOUNT_CONFIRMED:'false'},{GEOAPIFY_QUOTA_EXCLUSIVE_ACCOUNT:'false'},
  {GEOAPIFY_PREVIEW_PILOT_ENABLED:'true'},{GEOAPIFY_PILOT_RECONCILED:'false'},
  {GEOAPIFY_PREVIEW_TRANSIT_ENABLED:'true'}
 ]) assert.equal(routeCoverage({...env,...patch}).geoapifyFallback,undefined);
 assert.deepEqual(routeCoverage(env).geoapifyFallback,{maxWaypoints:10});
 const scope=setup();
 assert.equal((await resolveRoute(unique(56),'new-preview-approved',env,scope.fetcher)).region,'geoapify');
 assert.equal(scope.requests.length,1);
 assert.equal(scope.ledger.length,2);
 const paused=setup({quota:0});
 assert.equal((await resolveRoute(unique(57),'new-preview-paused',env,paused.fetcher)).status,'unavailable');
 assert.equal(paused.requests.length,0);
});

test('a new exact Preview ref needs the existing shared ledger, not a code change',async()=>{
 const ref='fix/provider-environment-authorization';
 const env={...withGeo,VERCEL_GIT_COMMIT_REF:ref,GEOAPIFY_APPROVED_PREVIEW_REF:ref,
  GEOAPIFY_PREVIEW_LEDGER_VERIFIED:'true',GEOAPIFY_PREVIEW_SHARED_LEDGER_ORIGIN:'https://ledger.upstash.io',
  GEOAPIFY_QUOTA_ACCOUNT:'wanderwhiz-quota'};
 for(const patch of [
  {VERCEL_GIT_COMMIT_REF:undefined,GEOAPIFY_APPROVED_PREVIEW_REF:undefined},
  {VERCEL_GIT_COMMIT_REF:'*',GEOAPIFY_APPROVED_PREVIEW_REF:'*'},
  {VERCEL_GIT_COMMIT_REF:'refs/heads/'+ref,GEOAPIFY_APPROVED_PREVIEW_REF:'refs/heads/'+ref},
  {VERCEL_GIT_COMMIT_REF:'fix//other',GEOAPIFY_APPROVED_PREVIEW_REF:'fix//other'},
  {VERCEL_GIT_COMMIT_REF:ref.toUpperCase()},
  {VERCEL_GIT_COMMIT_REF:ref+'\n',GEOAPIFY_APPROVED_PREVIEW_REF:ref+'\n'},
  {GEOAPIFY_APPROVED_PREVIEW_REF:ref+',other'},
  {GEOAPIFY_QUOTA_REDIS_TOKEN:''},{VERCEL_ENV:'production'},
 ]){
  const e={...env,...patch};
  assert.equal(routeCoverage(e).geoapifyFallback,undefined);
  assert.equal((await resolveRoute(car,'unauthorised-config',e,()=>assert.fail('no provider or ledger query'))).status,'not_covered');
 }
 const h=setup();
 assert.deepEqual(routeCoverage(env).geoapifyFallback,{maxWaypoints:10});
 const [first,second]=await Promise.all([resolveRoute(unique(58),'scoped-new-a',env,h.fetcher),resolveRoute(unique(58),'scoped-new-b',env,h.fetcher)]);
 assert.equal(first.region,'geoapify');assert.deepEqual(second,first);
 assert.equal(h.requests.length,1);assert.deepEqual(h.ledger.map(row=>row.action),['reserve','settle']);
});

test('a reconciled Singapore seven-stop partial response reserves all six legs and releases no unused reserve',async()=>{
 const points=Array.from({length:7},(_,i)=>[1.29+i*.002,103.85+i*.002]);
 const input={origin:points[0],destination:points.at(-1),waypoints:points.slice(1,-1),mode:'car',date:'2027-01-02',time:'10:01'};
 const h=setup({upstream:()=>Response.json({type:'FeatureCollection',features:[{type:'Feature',
  properties:{mode:'drive',distance_units:'meters',distance:7200,time:1080,legs:Array.from({length:6},()=>({distance:1200,time:180}))},
  geometry:{type:'MultiLineString',coordinates:points.slice(1).map((p,i)=>i===2?null:[points[i].slice().reverse(),p.slice().reverse()])}}]})});
 const data=await resolveRoute(input,'singapore-native-partial-metered',withGeo,h.fetcher);
 assert.equal(data.status,'partial');
 assert.equal(data.segments.filter(row=>row.status==='ok').length,5);
 assert.deepEqual(data.routes,[]);
 assert.deepEqual(h.ledger.map(x=>[x.action,x.credits]),[['reserve',12],['settle',12]]);
 assert.equal(h.requests.length,1);
});

test('paused shared ledger does not mislabel an otherwise configured multi-stop city as uncovered',async()=>{
 const h=setup({quota:0});
 const trip=unique(59,{waypoints:[[-33.9,151.19],[-33.92,151.18]]});
 const r=await resolveRoute(trip,'multi-paused-global-city',withGeo,h.fetcher);
 assert.deepEqual(r,{status:'unavailable',routes:[]});
 assert.equal(h.requests.length,0);
 assert.deepEqual(h.ledger.map(x=>x.action),['reserve']);
});

test('paused native backup preserves verified regional legs and marks unknown gaps unavailable',async()=>{
 const h=setup({quota:0});
 const region={id:'local-route',bounds:[-34,-33.8,151.1,151.3],modes:['car'],urlEnv:'ROUTE_ESTIMATE_LOCAL_URL'};
 const trip=unique(58,{waypoints:[[-33.88,151.21]],destination:[-35,150]});
 const result=await resolveRoute(trip,'partial-paused-geo',{...withGeo,...local,ROUTE_ESTIMATE_REGIONS:JSON.stringify([region])},h.fetcher);
 assert.equal(result.status,'partial');
 assert.deepEqual(result.routes,[]);
 assert.equal(result.segments[0].status,'ok');
 assert.equal(result.segments[1].status,'unavailable');
 assert.equal(h.regional.length,1);
 assert.equal(h.requests.length,0);
});

test('fully metered but unusable native multi-stop result cannot erase verified regional legs',async()=>{
 const input=unique(58,{waypoints:[[-33.9,151.19]]});
 const h=setup({
  upstream:()=>Response.json({type:'FeatureCollection',features:[{type:'Feature',
    properties:{mode:'drive',distance_units:'meters',distance:2200,time:480,legs:[{distance:1100,time:240},{distance:1100,time:240}]},
    geometry:{type:'MultiLineString',coordinates:[[],[]]},
  }]}),
 });
 let localCalls=0;
 const fetcher=(url,init)=>{
  if(new URL(url).hostname==='regional.example'&&++localCalls===2)return Response.json({status:'no_verified_route',routes:[]});
  return h.fetcher(url,init);
 };
 const result=await resolveRoute(input,'local-parts-preserved',{...withGeo,...local},fetcher);
 assert.equal(result.status,'partial');
 assert.deepEqual(result.routes,[]);
 assert.equal(result.segments.length,2);
 assert.equal(result.segments[0].status,'ok');
 assert.equal(result.segments[0].region,'local-route');
 assert.equal(result.segments[1].status,'no_verified_route');
 assert.equal(h.requests.length,1);
 assert.deepEqual(h.ledger.map(x=>[x.action,x.credits]),[['reserve',4],['settle',4]]);
});

test('a metered native data gap does not mask the approved global road fallback',async()=>{
 const h=setup({localResponse:{status:'no_verified_route',routes:[]},
  upstream:()=>Response.json({type:'FeatureCollection',features:[{type:'Feature',
    properties:{mode:'drive',distance_units:'meters',distance:1200,time:180,legs:[{distance:1200,time:180}]},
    geometry:{type:'MultiLineString',coordinates:[[]]},
  }]})});
 let globalCalls=0;
 const env={...withGeo,...local,ROUTE_ESTIMATE_WORLD_ROAD_URL:'https://world-road.example.org',
  ROUTE_ESTIMATE_WORLD_ROAD_ZERO_OVERAGE_CONFIRMED:'true',ROUTE_ESTIMATE_WORLD_ROAD_TOKEN:'synthetic-global'};
 const fetcher=(url,init)=>{
  if(new URL(url).hostname==='world-road.example.org'){globalCalls++;return Response.json(localRoute);}
  return h.fetcher(url,init);
 };
 const result=await resolveRoute(unique(59),'global-fallback-after-native-gap',env,fetcher);
 assert.equal(result.status,'ok');
 assert.equal(result.region,'global-road');
 assert.equal(globalCalls,1);
 assert.equal(h.requests.length,1);
 assert.deepEqual(h.ledger.map(x=>[x.action,x.credits]),[['reserve',2],['settle',2]]);
});

test('a documented batch path rejection remains an uncertain bill, not daily exhaustion or a retried supplier call',async()=>{
 const input=unique(57,{origin:[48.8606,2.3376],waypoints:[[48.8582,2.347],[48.8565,2.3547]],destination:[48.861,2.3526]});
 const known=setup({upstream:()=>Response.json({statusCode:400,error:'Bad Request',message:'No suitable edges near location. Please check waypoint coordinate order (lat/lon).'}, {status:400})});
 const result=await resolveRoute(input,'known-batch-path-rejection',withGeo,known.fetcher);
 assert.deepEqual(result,{status:'no_verified_route',routes:[]});
 assert.equal(known.requests.length,1,'do not auto fan out or retry a rejected billable request');
 assert.deepEqual(known.ledger.map(x=>[x.action,x.credits]),[['reserve',6],['settle-uncertain',56]]);
 assert.equal(known.ledger.at(-1).kind,'route-rejected');
 const opaque=setup({upstream:()=>Response.json({statusCode:400,message:'Unknown rejection'}, {status:400})});
 const next={...input,origin:[-6.8158,39.2893],destination:[-6.8234,39.2861],waypoints:undefined};
 assert.deepEqual(await resolveRoute(next,'unknown-path-rejection',withGeo,opaque.fetcher),{status:'unavailable',routes:[]});
 assert.equal(opaque.requests.length,1);
 assert.deepEqual(opaque.ledger.map(x=>[x.action,x.credits]),[['reserve',2],['settle-uncertain',52]]);
});

const routeFixtureAt=(origin,count,mode='walk',time='09:00')=>{
 const points=Array.from({length:count},(_,i)=>[origin[0]+i*.001,origin[1]+i*.001]);
 return {origin:points[0],destination:points.at(-1),...(count>2?{waypoints:points.slice(1,-1)}:{}),date:'2027-03-20',time,mode};
};

test('seven-stop walk and drive plus repeated checks reuse the same native results, not a 12-leg IP lock',async()=>{
 const h=setup(),env={...withGeo,GEOAPIFY_QUOTA_ACCOUNT:'rate-window-seven-stops'};
 const caller='same-session-seven-stops';
 const walk=routeFixtureAt([1.2831,103.8607],7);
 const drive={...walk,mode:'car'};
 for(const input of [walk,drive])assert.equal((await resolveRoute(input,caller,env,h.fetcher)).status,'ok');
 assert.equal(h.requests.length,2);
 // Previously two whole-day, six-leg requests exhausted the per-IP limit;
 // returning to Walk (even though cached) failed before reaching the cache.
 for(const input of [walk,drive,walk])assert.equal((await resolveRoute(input,caller,env,h.fetcher)).status,'ok');
 assert.equal(h.requests.length,2);
 const revised={...walk,time:'09:15'};
 assert.equal((await resolveRoute(revised,caller,env,h.fetcher)).status,'ok');
 assert.equal(h.requests.length,3);
 assert.deepEqual(h.ledger.map(row=>[row.action,row.credits]),[
  ['reserve',12],['settle',6],['reserve',12],['settle',6],['reserve',12],['settle',6]
 ]);
 assert.ok(h.ledger.filter(row=>row.action==='reserve').every(row=>row.risk===50));
});

test('one caller can check 2/4/7-stop walks and drives across seven cities with the same shared ledger; raw abuse and new work stay bounded',async t=>{
 const h=setup(),env={...withGeo,GEOAPIFY_QUOTA_ACCOUNT:'rate-window-seven-cities'};
 const ip='same-session-seven-cities';
 let now=Date.now();
 t.mock.method(Date,'now',()=>now);
 const cities=[[1.2831,103.8607],[-37.815,144.965],[35.68,139.76],[41.90,12.49],
  [38.91,121.62],[-6.81,39.28],[48.85,2.35]];
 const counts=[7,4,2,7,4,2,7];
 const requests=cities.flatMap((origin,i)=>['walk','car'].map(mode=>routeFixtureAt(origin,counts[i],mode)));
 for(const input of requests.slice(0,12))assert.equal((await resolveRoute(input,ip,env,h.fetcher)).status,'ok');
 assert.equal(h.requests.length,12);
 assert.equal((await resolveRoute(requests[12],ip,env,h.fetcher)).notice,'route_rate_limited');
 assert.equal(h.requests.length,12,'new work over twelve actual native calls is denied before supplier access');
 for(let i=0;i<47;i++)assert.equal((await resolveRoute(requests[0],ip,env,h.fetcher)).status,'ok','cached repeat does not spend new work');
 assert.equal((await resolveRoute(requests[0],ip,env,h.fetcher)).notice,'route_rate_limited','separate raw overhead cap of 60 remains');
 assert.equal(h.requests.length,12);
 now+=60_000;
 for(const input of requests.slice(12))assert.equal((await resolveRoute(input,ip,env,h.fetcher)).status,'ok');
 assert.equal(h.requests.length,14);
 const settlements=h.ledger.filter(row=>row.action==='settle');
 assert.equal(settlements.length,14);
 assert.equal(settlements.reduce((n,row)=>n+row.credits,0),52,'each actual hop remains charged; HTTP guard is not quota');
 assert.equal(new Set(h.ledger.map(row=>row.account)).size,1,'all cities and modes use one account ledger key');
 assert.ok(h.ledger.every(row=>row.limit===2850&&row.conservativeLimit===2850),'neither IP limit nor batching changes daily admission');
 assert.ok(h.ledger.filter(row=>row.action==='reserve').every(row=>row.risk===50));
});

test('simultaneous seven-stop ordered route duplicates share one new native work unit and settlement',async()=>{
 const h=setup(),env={...withGeo,GEOAPIFY_QUOTA_ACCOUNT:'rate-window-concurrent-batch'};
 const walk=routeFixtureAt([1.2831,103.8607],7);
 const results=await Promise.all(Array.from({length:15},()=>resolveRoute(walk,'same-session-many-waiters',env,h.fetcher)));
 assert.ok(results.every(r=>r.status==='ok'));
 assert.equal(h.requests.length,1);
 assert.equal(h.ledger.length,2);
 assert.deepEqual(h.ledger.map(row=>[row.action,row.credits]),[['reserve',12],['settle',6]]);
});
