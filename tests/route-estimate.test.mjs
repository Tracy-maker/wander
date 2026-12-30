import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveRoute,validRouteRequest,routeCoverage} from '../server/route-estimate.mjs';
import {fixtureRoad,fixturePolyline} from './fixtures/route-geometry.mjs';
const sample={origin:[35.66,139.68],destination:[35.65,139.71],date:'2026-12-16',time:'09:00',mode:'walk'};
const tokyo={id:'tokyo',bounds:[35.55,35.79,139.57,139.85],modes:['walk','car','transit'],urlEnv:'ROUTE_ESTIMATE_TOKYO_URL'};
const melbourne={id:'melbourne',bounds:[-38,-37.72,144.82,145.11],modes:['walk','car','transit'],urlEnv:'ROUTE_ESTIMATE_MELBOURNE_URL'};
const config={ROUTE_ESTIMATE_REGIONS:JSON.stringify([tokyo]),ROUTE_ESTIMATE_TOKYO_URL:'https://route-engine.example.org',ROUTE_ESTIMATE_TOKEN:'synthetic'};
test('route requests require valid coordinates, mode, date and clock',()=>{
 assert.ok(validRouteRequest(sample));
 for(const v of [null,{...sample,mode:'cycling'},{...sample,time:'25:11'},{...sample,date:'2026-02-30'},{...sample,origin:[35,181]},{...sample,origin:['35',139]}])assert.equal(validRouteRequest(v),false);
});
test('coverage and configuration cannot invent a route or call an arbitrary provider',async()=>{
 const unexpected=()=>assert.fail('must not fetch');
 assert.deepEqual(await resolveRoute(sample,'a',{},unexpected),{status:'not_covered',routes:[]});
 assert.deepEqual(await resolveRoute({...sample,origin:[-37.8,144.9]},'b',config,unexpected),{status:'not_covered',routes:[]});
});
test('router proxy sends only coordinates, local departure and mode',async()=>{
 const result=await resolveRoute({...sample,user:'private',city:'extra'},'c',config,async(url,init)=>{
  assert.equal(url.origin,'https://route-engine.example.org');
  assert.equal(url.pathname,'/v1/check');
  assert.deepEqual(JSON.parse(init.body),sample);
  assert.equal(init.redirect,'error');
  assert.equal(init.headers.Authorization,'Bearer synthetic');
  return Response.json({status:'no_verified_route',routes:[]});
 });
 assert.equal(result.status,'no_verified_route');
 assert.deepEqual(result.routes,[]);
});

test('Melbourne uses its own host and parks unknown regions on verification fallback',async()=>{
 const body={...sample,origin:[-37.80708,144.95681],destination:[-37.92632,144.98640],mode:'walk'};
 const local={...config,ROUTE_ESTIMATE_REGIONS:JSON.stringify([tokyo,melbourne]),ROUTE_ESTIMATE_MELBOURNE_URL:'https://melbourne-router.example.org'};
 const result=await resolveRoute(body,'mel-test',local,async(url,init)=>{
  assert.equal(url.origin,'https://melbourne-router.example.org');
  assert.deepEqual(JSON.parse(init.body),body);
  return Response.json(fixtureRoad(body));
 });
 assert.equal(result.region,'melbourne');
});

test('Perth and added regions are configured centrally, using coordinates rather than city names',async()=>{
 const env={...config,ROUTE_ESTIMATE_PERTH_URL:'https://perth-router.example.org',ROUTE_ESTIMATE_PERTH_TOKEN:'region-only',ROUTE_ESTIMATE_TEST_ZONE_URL:'https://new-region.example.org',ROUTE_ESTIMATE_REGIONS:JSON.stringify([{id:'perth',bounds:[-32.43,-31.60,115.61,116.10],modes:['walk','car','transit'],urlEnv:'ROUTE_ESTIMATE_PERTH_URL',tokenEnv:'ROUTE_ESTIMATE_PERTH_TOKEN'},{id:'test-zone',bounds:[1,2,103,104],modes:['transit'],urlEnv:'ROUTE_ESTIMATE_TEST_ZONE_URL'}])};
 const perth={...sample,origin:[-31.9489,115.8611],destination:[-31.9505,115.8601],mode:'walk'};
 const fetchAt=(host,token='synthetic')=>async (url,opts)=>{assert.equal(opts.headers.Authorization,'Bearer '+token);assert.equal(url.hostname,host);return Response.json(fixtureRoad(JSON.parse(opts.body)));};
 assert.equal((await resolveRoute(perth,'perth-ok',env,fetchAt('perth-router.example.org','region-only'))).region,'perth');
 assert.equal((await resolveRoute({...perth,origin:[55,11]},'perth-cross',env,()=>assert.fail('must not guess coverage'))).status,'not_covered');
 const newCity={...sample,origin:[1.3,103.7],destination:[1.35,103.72],mode:'transit'};
 assert.equal(validRouteRequest(newCity),false);
 assert.equal((await resolveRoute(newCity,'test-zone',env,()=>assert.fail('retired route must not fetch'))).status,'not_covered');
 assert.ok(!routeCoverage(env).regions.some(r=>r.id==='test-zone'||r.modes.includes('transit')));
 assert.equal((await resolveRoute({...newCity,mode:'car'},'test-zone-road',env,()=>assert.fail('transit mode only'))).status,'not_covered');
});

test('optional global roads never answer transit and do not replace verified pilot engines',async()=>{
 const env={...config,ROUTE_ESTIMATE_TOKEN:'test-private',ROUTE_ESTIMATE_WORLD_ROAD_URL:'https://world-road.example.org',ROUTE_ESTIMATE_WORLD_ROAD_TOKEN:'world-only',ROUTE_ESTIMATE_WORLD_ROAD_ZERO_OVERAGE_CONFIRMED:'true'};
 const cape={...sample,origin:[-33.93,18.42],destination:[-33.95,18.44]};
 const countries=[cape,{...sample,origin:[-31.95,115.86],destination:[-31.96,115.87]},{...sample,origin:[48.85,2.35],destination:[48.86,2.36]}];
 for(const [i,body] of countries.entries())for(const mode of ['walk','car']){
  assert.equal((await resolveRoute({...body,mode},'world-'+i+'-'+mode,env,async (url, init)=>{assert.equal(url.hostname,'world-road.example.org');assert.equal(init.headers.Authorization,'Bearer world-only');return Response.json(fixtureRoad({...body,mode}));})).region,'global-road');
 }
 assert.equal((await resolveRoute({...cape,mode:'transit'},'transit-no-global',env,()=>assert.fail('never send transit to streets'))).status,'not_covered');
 assert.equal((await resolveRoute(sample,'tokyo-priority',env,async url=>{assert.equal(url.hostname,'route-engine.example.org');return Response.json(fixtureRoad(sample));})).region,'tokyo');
 const json=JSON.stringify(routeCoverage(env));
 assert.ok(json.includes('global-road'));assert.ok(json.includes('tokyo'));
 assert.ok(!json.includes('test-private')&&!json.includes('example.org')&&!json.includes('perth'));
 assert.equal(routeCoverage({...env,ROUTE_ESTIMATE_REGIONS:'[]'}).regions.some(r=>r.id==='tokyo'),false,'even the original routes are configuration-driven');
 for(const blocked of [
  {...env,ROUTE_ESTIMATE_WORLD_ROAD_ZERO_OVERAGE_CONFIRMED:undefined},
  {...env,ROUTE_ESTIMATE_WORLD_ROAD_TOKEN:undefined},
  {...env,ROUTE_ESTIMATE_WORLD_ROAD_ZERO_OVERAGE_CONFIRMED:'yes'},
 ]){
  assert.ok(!routeCoverage(blocked).regions.some(region=>region.id==='global-road'));
  assert.equal((await resolveRoute(cape,'no-risk',blocked,()=>assert.fail('never call unapproved world routes'))).status,'not_covered');
 }
 const wrongProvider={...env,ROUTE_ESTIMATE_WORLD_ROAD_URL:undefined,ROUTE_ESTIMATE_REGIONS:JSON.stringify([{...tokyo,bounds:null,modes:['walk']}])};
 assert.deepEqual(routeCoverage(wrongProvider).regions,[]);
});

test('one explicitly enabled shared-road fallback fills a regional data gap, never a failed request',async()=>{
 const env={...config,ROUTE_ESTIMATE_WORLD_ROAD_URL:'https://world-road.example.org',ROUTE_ESTIMATE_WORLD_ROAD_TOKEN:'world-only',ROUTE_ESTIMATE_WORLD_ROAD_ZERO_OVERAGE_CONFIRMED:'true'};
 for (const gap of ['not_covered','no_verified_route']) {
  const calls=[];
  const response=await resolveRoute(sample,'world-gap-'+gap,env,async(url,init)=>{
   calls.push(url.hostname);
   assert.deepEqual(JSON.parse(init.body),sample);
   if(calls.length===1)return Response.json({status:gap,routes:[]});
   assert.equal(init.headers.Authorization,'Bearer world-only');
   assert.equal(init.headers['x-vercel-trusted-oidc-idp-token'],undefined);
   return Response.json(fixtureRoad(sample));
  });
  assert.equal(response.region,'global-road');
  assert.deepEqual(calls,['route-engine.example.org','world-road.example.org']);
 }
 for (const [index,body,overrides,first] of [
  [0,sample,{},()=>new Response(null,{status:429})],
  [1,sample,{},()=>new Response(null,{status:503})],
  [2,sample,{},()=>{throw new Error('network');}],
  [3,{...sample,mode:'transit'},{},()=>Response.json({status:'no_verified_route',routes:[]})],
  [4,sample,{ROUTE_ESTIMATE_WORLD_ROAD_ZERO_OVERAGE_CONFIRMED:'false'},()=>Response.json({status:'not_covered',routes:[]})],
  [5,sample,{ROUTE_ESTIMATE_WORLD_ROAD_URL:env.ROUTE_ESTIMATE_TOKYO_URL},()=>Response.json({status:'not_covered',routes:[]})],
 ]) {
  let calls=0;
  const checked=await resolveRoute(body,'no-extra-'+index,{...env,...overrides},async()=>{
   assert.equal(++calls,1);
   return first();
  });
  assert.notEqual(checked.status,'ok');
  assert.equal(calls,index===3?0:1);
 }
 const nothing=await resolveRoute(sample,'no-fake-route',env,async url=>Response.json(url.hostname==='world-road.example.org'?{status:'ok',routes:[]}:{status:'no_verified_route',routes:[]}));
 assert.deepEqual(nothing,{status:'no_verified_route',routes:[]});
});

test('concurrent identical public routes share one upstream request, settled responses do not',async()=>{
 let calls=0,release;
 const waiting=new Promise(resolve=>{release=resolve;});
 const fetched=async(_url,init)=>{
  calls++;
  await waiting;
  return Response.json(fixtureRoad(JSON.parse(init.body),222));
 };
 const a=resolveRoute(sample,'coalesced-a',config,fetched);
 const b=resolveRoute({...sample,untrustedMetadata:'do not include this'},'coalesced-b',config,fetched);
 assert.equal(calls,1);
 const c=resolveRoute({...sample,time:'09:02'},'not-coalesced-time',config,fetched);
 const d=resolveRoute({...sample,mode:'car'},'not-coalesced-mode',config,fetched);
 const e=resolveRoute(sample,'not-coalesced-provider', {...config,ROUTE_ESTIMATE_TOKEN:'separate-scope'},fetched);
 const f=resolveRoute({...sample,origin:sample.destination,destination:sample.origin},'not-coalesced-order',config,fetched);
 assert.equal(calls,5);
 release();
 const results=await Promise.all([a,b,c,d,e,f]);
 assert.ok(results.every(r=>r.region==='tokyo'));
 assert.deepEqual(results[0],results[1]);
 await resolveRoute(sample,'settled-result-is-not-a-cache-hit',config,fetched);
 assert.equal(calls,6);
});

test('an outage shared by concurrent requests is never retained for the next attempt',async()=>{
 let calls=0;
 const fetcher=async()=>{
  calls++;
  return calls===1?new Response(null,{status:429}):Response.json(fixtureRoad(sample,24));
 };
 const [a,b]=await Promise.all([resolveRoute(sample,'coalesced-outage-a',config,fetcher),resolveRoute(sample,'coalesced-outage-b',config,fetcher)]);
 assert.equal(a.status,'unavailable');
 assert.equal(b.status,'unavailable');
 assert.equal(calls,1);
 assert.equal((await resolveRoute(sample,'recovery-check',config,fetcher)).status,'ok');
 assert.equal(calls,2);
});

test('the shared road layer preserves the three historical regions in every existing mode',async()=>{
 const perth={id:'perth',bounds:[-32.43,-31.60,115.61,116.10],modes:['walk','car','transit'],urlEnv:'ROUTE_ESTIMATE_PERTH_URL'};
 const controls=[
  [tokyo,[35.68124,139.76712],[35.68955,139.69171]],
  [melbourne,[-37.815,144.966],[-37.822,144.973]],
  [perth,[-31.95,115.86],[-31.955,115.855]],
 ];
 const env={ROUTE_ESTIMATE_REGIONS:JSON.stringify(controls.map(([region])=>region)),ROUTE_ESTIMATE_TOKEN:'simulated',
  ROUTE_ESTIMATE_WORLD_ROAD_URL:'https://global-road.example.org',ROUTE_ESTIMATE_WORLD_ROAD_TOKEN:'simulated-world',
  ROUTE_ESTIMATE_WORLD_ROAD_ZERO_OVERAGE_CONFIRMED:'true'};
 for(const [region] of controls)env[region.urlEnv]='https://'+region.id+'.example.org';
 for(const [region,origin,destination] of controls){
  for(const mode of region.modes.filter(mode=>mode!=='transit')){
   const visited=[];
   const result=await resolveRoute({...sample,origin,destination,mode},'history-'+region.id+'-'+mode,env,async(url,options)=>{
    visited.push(url.hostname);
    assert.equal(JSON.parse(options.body).mode,mode);
    return Response.json(fixtureRoad({origin,destination,mode},200));
   });
   assert.equal(result.region,region.id);
   assert.deepEqual(visited,[region.id+'.example.org']);
  }
  let calls=0;
  const miss=await resolveRoute({...sample,origin,destination,mode:'transit'},'historical-transit-gap-'+region.id,env,async url=>{
   calls++;
   assert.equal(url.hostname,region.id+'.example.org');
   return Response.json({status:'no_verified_route',routes:[]});
  });
  assert.equal(miss.status,'not_covered');
  assert.equal(calls,0);
 }
});

test('one scoped protected road host serves multiple footprints, never transit or another branch',async()=>{
 const host='https://shared-road-pilot-team.vercel.app';
 const env={...config,VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'quality/unified-remediation',
  ROUTE_ESTIMATE_SHARED_PILOT_URL:host,ROUTE_ESTIMATE_SHARED_PILOT_PREVIEW_TRUSTED_URL:host,
  ROUTE_ESTIMATE_SHARED_PILOT_TOKEN:'preview-pilot-only',ROUTE_ESTIMATE_SHARED_PILOT_ZERO_OVERAGE_CONFIRMED:'true'};
 const snapshot=routeCoverage(env),ids=snapshot.regions.map(p=>p.id);
 assert.deepEqual(ids,['tokyo','shared-djibouti','shared-liechtenstein','shared-male','shared-tokyo-wards','shared-fiji','shared-belize','shared-suriname']);
 assert.equal(snapshot.regions[0].maxConcurrentLegs,undefined);
 assert.ok(snapshot.regions.slice(1).every(row=>row.maxConcurrentLegs===1));
 assert.ok(!JSON.stringify(snapshot).includes(host));
 assert.ok(!JSON.stringify(snapshot).includes('preview-pilot-only'));
 const q={...sample,origin:[4.17811,73.50998],destination:[4.17125,73.51558]};
 const calls=[];
 const fetchPilot=async (url,init)=>{
  calls.push(url.origin);
  assert.equal(init.headers.Authorization,'Bearer preview-pilot-only');
  assert.equal(init.headers['x-vercel-trusted-oidc-idp-token'],'synthetic-oidc');
  return Response.json({...fixtureRoad(JSON.parse(init.body),51),coverage:'network'});
 };
 assert.equal((await resolveRoute(q,'shared-pilot-a',env,fetchPilot,async()=>'synthetic-oidc')).region,'shared-male');
 const b={...sample,origin:[47.13924,9.52209],destination:[47.16611,9.50827],mode:'car'};
 assert.equal((await resolveRoute(b,'shared-pilot-b',env,fetchPilot,async()=>'synthetic-oidc')).region,'shared-liechtenstein');
 for (const [id,origin,destination] of [
  ['fiji',[-18.146,178.427],[-18.139,178.424]],
  ['belize',[17.495,-88.187],[17.489,-88.188]],
  ['suriname',[5.827,-55.158],[5.833,-55.157]],
 ]) assert.equal((await resolveRoute({...q,origin,destination},'shared-pilot-'+id,env,fetchPilot,async()=>'synthetic-oidc')).region,'shared-'+id);
 assert.deepEqual(calls,Array(5).fill(host));

 for (const blocked of [
  {...env,VERCEL_ENV:'production'},
  {...env,VERCEL_GIT_COMMIT_REF:'other-branch'},
  {...env,ROUTE_ESTIMATE_SHARED_PILOT_PREVIEW_TRUSTED_URL:'https://unrelated.vercel.app'},
  {...env,ROUTE_ESTIMATE_SHARED_PILOT_ZERO_OVERAGE_CONFIRMED:'false'},
 ]) assert.equal((await resolveRoute(q,'shared-pilot-blocked',blocked,()=>assert.fail('protected road backend must not be called'))).status,'not_covered');
 assert.equal((await resolveRoute({...q,mode:'transit'},'shared-pilot-transit',env,()=>assert.fail('street network is not transit'))).status,'not_covered');
 assert.equal((await resolveRoute({...q,destination:b.destination},'shared-pilot-cross',env,()=>assert.fail('cross-footprint road not covered'))).status,'not_covered');
});

test('road shards change independently by coordinate, not transit or environment',async()=>{
 const legacy='https://seven-footprints-team.vercel.app';
 const core='https://core-immutable-team.vercel.app';
 const first='https://small-pack-first-team.vercel.app';
 const next='https://small-pack-next-team.vercel.app';
 const entry=(pack,url)=>({pack,url,trustedUrl:url,zeroOverage:true});
 const env={...config,VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'quality/unified-remediation',
  ROUTE_ESTIMATE_SHARED_PILOT_URL:legacy,ROUTE_ESTIMATE_SHARED_PILOT_PREVIEW_TRUSTED_URL:legacy,
  ROUTE_ESTIMATE_SHARED_PILOT_TOKEN:'scoped-road',ROUTE_ESTIMATE_SHARED_PILOT_ZERO_OVERAGE_CONFIRMED:'true'};
 const targets=(b)=>JSON.stringify({schema:1,targets:[entry('core',core),entry('islands-mainland',b)]});
 const q={...sample,origin:[-18.146,178.427],destination:[-18.139,178.424]};
 const male={...q,origin:[4.17811,73.50998],destination:[4.17125,73.51558]};
 const call=async (body,expected,overrides={},id='')=>resolveRoute(body,'shard-'+id, {...env,...overrides},async (url,init)=>{
  assert.equal(url.origin,expected);
  assert.equal(init.headers['x-vercel-trusted-oidc-idp-token'],'oidc');
  assert.equal(init.headers.Authorization,'Bearer scoped-road');
  return Response.json(fixtureRoad(body,111));
 },async()=>'oidc');
 for(const [index,host] of [first,next].entries()){
  const enabled={ROUTE_ESTIMATE_SHARED_PACK_TARGETS:targets(host)};
  for(const mode of ['walk','car']){
   assert.equal((await call({...q,mode},host,enabled,'fiji'+mode+index)).region,'shared-fiji');
   assert.equal((await call({...male,mode},core,enabled,'male'+mode+index)).region,'shared-male');
  }
  for(const data of [{...q,mode:'transit'},{...q,destination:male.destination}])
   assert.equal((await resolveRoute(data,'shard-gap',{...env,...enabled},()=>assert.fail('not a route in one footprint'))).status,'not_covered');
  assert.ok(!JSON.stringify(routeCoverage({...env,...enabled})).includes(host));
 }
 const invalid=JSON.stringify({schema:1,targets:[entry('core',core),{...entry('islands-mainland',next),trustedUrl:first}]});
 assert.equal((await call(q,legacy,{ROUTE_ESTIMATE_SHARED_PACK_TARGETS:invalid},'invalid')).region,'shared-fiji');
 assert.equal((await resolveRoute(q,'shard-prod',{...env,VERCEL_ENV:'production',ROUTE_ESTIMATE_SHARED_PACK_TARGETS:targets(next)},()=>assert.fail('preview only'))).status,'not_covered');
});

test('new data-only footprints require explicitly bound Preview packs',async()=>{
 const old='https://existing-compatibility.vercel.app',next='https://regional-candidate.vercel.app';
 const base={...config,VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'quality/unified-remediation',
  ROUTE_ESTIMATE_SHARED_PILOT_URL:old,ROUTE_ESTIMATE_SHARED_PILOT_PREVIEW_TRUSTED_URL:old,
  ROUTE_ESTIMATE_SHARED_PILOT_TOKEN:'scoped-shared',ROUTE_ESTIMATE_SHARED_PILOT_ZERO_OVERAGE_CONFIRMED:'true'};
 const enabled={...base,ROUTE_ESTIMATE_SHARED_PACK_TARGETS:JSON.stringify({schema:1,targets:[
  {pack:'regional-261216',url:next,trustedUrl:next,zeroOverage:true},
  {pack:'au-southeast-261212',url:'https://au-reviewed-candidate.vercel.app',trustedUrl:'https://au-reviewed-candidate.vercel.app',zeroOverage:true},
 ]})};
 const controls=[
  ['mauritius',[-20.1603226,57.497644],[-20.1642184,57.5035001]],
  ['panama',[8.954255,-79.5367957],[8.9520441,-79.534914]],
  ['uruguay',[-34.9058186,-56.1995694],[-34.9074751,-56.204295]],
  ['new-caledonia',[-22.2761359,166.445282],[-22.2704675,166.4422155]],
  ['isle-of-man',[54.1478356,-4.4826907],[54.1558125,-4.4774855]],
  ['victoria-metro',[-37.8151563,144.9698364],[-37.804705788845,144.969268527626]],
 ];
 for(const [id,origin,destination] of controls){
  const body={...sample,origin,destination};
  assert.ok(!routeCoverage(base).regions.some(r=>r.id==='shared-'+id));
  assert.equal((await resolveRoute(body,id+'-unbound',base,()=>assert.fail('unbound pack not in legacy image'))).status,'not_covered');
  for(const mode of ['walk','car']){
   assert.equal((await resolveRoute({...body,mode},id+mode,enabled,async (url,init)=>{
    assert.equal(url.origin,id==='victoria-metro'?'https://au-reviewed-candidate.vercel.app':next);
    assert.equal(init.headers['x-vercel-trusted-oidc-idp-token'],'synthetic');
    return Response.json(fixtureRoad({...body,mode}));
   },async()=>'synthetic')).region,'shared-'+id);
  }
  assert.equal((await resolveRoute({...body,mode:'transit'},id+'transit',enabled,()=>assert.fail('road-only pack'))).status,'not_covered');
 }
});

test('the Southeast Australia road pack does not claim adjacent unchecked areas',async()=>{
 const origin='https://au-reviewed-candidate.vercel.app';
 const env={...config,VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'quality/unified-remediation',
  ROUTE_ESTIMATE_SHARED_PILOT_TOKEN:'scoped-shared',ROUTE_ESTIMATE_SHARED_PILOT_ZERO_OVERAGE_CONFIRMED:'true',
  ROUTE_ESTIMATE_SHARED_PACK_TARGETS:JSON.stringify({schema:1,targets:[
   {pack:'au-southeast-261212',url:origin,trustedUrl:origin,zeroOverage:true},
  ]})};
 assert.deepEqual(routeCoverage(env).regions.find(r=>r.id==='shared-victoria-metro').modes,['walk','car']);
 const request={...sample,origin:[-37.8151563,144.9698364],destination:[-38.011,145.09]};
 assert.equal((await resolveRoute(request,'se-australia-outside',env,
  ()=>assert.fail('source halo is not a routable footprint'))).status,'not_covered');
 assert.ok(!routeCoverage({...env,VERCEL_ENV:'production'}).regions.some(r=>r.id==='shared-victoria-metro'));
});

test('explicit protected router ref stays origin-scoped and cannot inherit the shared pilot packs',()=>{
 const ref='fix/provider-environment-authorization',host='https://one-road-team.vercel.app';
 const base={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:ref,
  ROUTE_ESTIMATE_REGIONS:JSON.stringify([{id:'regional',bounds:[-36,-32,148,153],modes:['walk'],urlEnv:'ROUTE_ESTIMATE_REGIONAL_URL',tokenEnv:'ROUTE_ESTIMATE_REGIONAL_TOKEN',previewTrustEnv:'ROUTE_ESTIMATE_REGIONAL_PREVIEW_TRUSTED_URL'}]),
  ROUTE_ESTIMATE_REGIONAL_URL:host,ROUTE_ESTIMATE_REGIONAL_TOKEN:'synthetic-token',
  ROUTE_ESTIMATE_REGIONAL_PREVIEW_TRUSTED_URL:host,ROUTE_ESTIMATE_SHARED_PILOT_URL:host,
  ROUTE_ESTIMATE_SHARED_PILOT_PREVIEW_TRUSTED_URL:host,ROUTE_ESTIMATE_SHARED_PILOT_TOKEN:'synthetic-pilot-token',
  ROUTE_ESTIMATE_SHARED_PILOT_ZERO_OVERAGE_CONFIRMED:'true'};
 assert.deepEqual(routeCoverage(base).regions,[]);
 const approved={...base,ROUTE_ESTIMATE_APPROVED_PREVIEW_REF:ref};
 assert.deepEqual(routeCoverage(approved).regions.map(x=>[x.id,x.coldStart]),[['regional',true]]);
 assert.deepEqual(routeCoverage({...approved,ROUTE_ESTIMATE_REGIONAL_PREVIEW_TRUSTED_URL:'https://elsewhere.vercel.app'}).regions,[]);
 assert.deepEqual(routeCoverage({...approved,VERCEL_ENV:'production'}).regions,[]);
});

test('single-leg regional and legacy routes require usable geometry even without Geoapify',async()=>{
 const env={...config,ROUTE_ESTIMATE_WORLD_ROAD_URL:'https://world-road.example.org',ROUTE_ESTIMATE_WORLD_ROAD_TOKEN:'world-only',ROUTE_ESTIMATE_WORLD_ROAD_ZERO_OVERAGE_CONFIRMED:'true'};
 for(const mode of ['walk','car']){
  const body={...sample,mode};
  const invalid=[{status:'ok',routes:[]},{status:'ok',routes:[{totalSeconds:100,legs:[{mode:mode==='transit'?'WALK':mode==='walk'?'WALK':'CAR',geometrySource:'stop_sequence_only',distance:120,legGeometry:{points:'o}zFoskxRkKfI'}}]}]}];
  if(mode==='transit')invalid.push({status:'ok',routes:[{totalSeconds:100,legs:[{mode:'UNKNOWN'}]}]});
  else invalid.push({status:'ok',routes:[{totalSeconds:100,legs:[{mode:mode==='walk'?'WALK':'CAR',geometrySource:'street_network',distance:120,legGeometry:{points:'??'}}]}]});
  for(const [i,payload] of invalid.entries()){
   assert.equal((await resolveRoute(body,'invalid-primary-'+mode+i,env,async()=>Response.json(payload))).status,'unavailable');
   // Legacy global roads do not serve transit. Do not attempt it.
   if(mode!=='transit')assert.equal((await resolveRoute(body,'invalid-alternative-'+mode+i,env,async url=>Response.json(url.hostname==='world-road.example.org'?payload:{status:'no_verified_route',routes:[]}))).status,'no_verified_route');
  }
  assert.equal((await resolveRoute(body,'valid-primary-'+mode,env,async()=>Response.json(fixtureRoad({...body,mode})))).status,'ok');
  if(mode!=='transit')assert.equal((await resolveRoute(body,'valid-alternative-'+mode,env,async url=>Response.json(url.hostname==='world-road.example.org'?fixtureRoad({...body,mode}):{status:'no_verified_route',routes:[]}))).status,'ok');
 }
});

test('the existing per-client anti-abuse window is distinguished from shared daily routing allowance',async()=>{
 let calls=0;
 const fetcher=async(_url,init)=>{calls++;return Response.json(fixtureRoad(JSON.parse(init.body)));};
 const ip='fixture-road-abuse-limit-distinct';
 const many={...sample,waypoints:Array.from({length:8},(_,i)=>[35.61+i*.003,139.65+i*.003])};
 const three={...sample,waypoints:[[35.64,139.69],[35.63,139.70]]};
 assert.equal((await resolveRoute(many,ip,config,fetcher)).status,'ok');
 assert.equal((await resolveRoute(three,ip,config,fetcher)).status,'ok');
 assert.equal(calls,12);
 assert.deepEqual(await resolveRoute(sample,ip,config,fetcher),{status:'unavailable',routes:[],notice:'route_rate_limited'});
 assert.equal(calls,12,'rejected client request must not hit a provider');
 assert.equal((await resolveRoute(sample,'independent-client',config,fetcher)).status,'ok');
 assert.equal(calls,13);
});


test('regional road must connect requested pins; reversed, distant, or discontinuous valid shapes are not route evidence',async()=>{
 const candidate=fixtureRoad(sample);
 const path=points=>({mode:'WALK',distance:100,geometrySource:'street_network',legGeometry:{points:fixturePolyline(points)}});
 for(const [index,legs] of [
  [path([[-33.87,151.20],[-33.88,151.21]])],
  [path([sample.destination,sample.origin])],
  [path([sample.origin,[35.66,139.685]]),path([[35.66,139.7],sample.destination])],
 ].entries()){
  const response=await resolveRoute(sample,'unrelated-road-'+index,config,async()=>Response.json({...candidate,routes:[{totalSeconds:100,legs}]}));
  assert.equal(response.status,'unavailable');assert.deepEqual(response.routes,[]);
 }
 // An ordinary road snap within the documented tolerance remains usable.
 const near=path([[35.6601,139.6801],[35.6501,139.7101]]);
 assert.equal((await resolveRoute(sample,'valid-nearby-snap',config,async()=>Response.json({...candidate,routes:[{totalSeconds:100,legs:[near]}]}))).status,'ok');
});
