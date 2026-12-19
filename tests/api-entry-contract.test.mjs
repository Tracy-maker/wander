import {test} from 'node:test';
import assert from 'node:assert/strict';
import cityGuide from '../api/city-guide.mjs';
import discover from '../api/discover.mjs';
import events from '../api/events.mjs';
import health from '../api/health.mjs';
import travelAgent from '../api/travel-agent.mjs';

async function invoke(handler, method, query={}) {
  const result={headers:{}};
  const response={
    setHeader(key,value) { result.headers[key]=value; },
    status(code) { result.status=code; return this; },
    json(payload) { result.payload=payload; return this; }
  };
  await handler({method,query,headers:{},socket:{remoteAddress:'contract-fixture'}},response);
  return result;
}

test('Vercel route files keep method, validation response, and cache/JSON response headers', async () => {
  for (const [handler,message] of [
    [cityGuide,'City guide unavailable. Try again shortly.'],
    [discover,'Invalid place search.'],
    [events,'Invalid event search.']
  ]) {
    const method=await invoke(handler,'POST');
    assert.equal(method.status,405);
    assert.equal(method.headers.Allow,'GET');
    assert.equal(method.headers['X-Wander-API-Version'],'1');
    assert.deepEqual(method.payload,{message:'GET required.'});
    assert.equal(method.headers['Cache-Control'],'private, no-store');
    assert.equal(method.headers['X-Content-Type-Options'],'nosniff');
    const query=await invoke(handler,'GET');
    assert.equal(query.status,400);
    assert.equal(query.headers['X-Wander-API-Version'],'1');
    assert.deepEqual(query.payload,{message});
  }

  const agent=await invoke(travelAgent,'GET');
  assert.equal(agent.status,405);
  assert.equal(agent.headers.Allow,'POST');
  assert.equal(agent.headers['Cache-Control'],'no-store');
  assert.deepEqual(agent.payload,{message:'POST required.'});
});

test('hosted health endpoint is cheap, versioned liveness and never probes a provider', async () => {
  const oldFetch = globalThis.fetch;
  let fetches = 0;
  globalThis.fetch = async () => { fetches++; throw new Error('Health must not use outbound fetch'); };
  try {
    const result = await invoke(health, 'GET', {ip:'fake-user',token:'fake-token'});
    assert.deepEqual(result, {
      headers: {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Wander-API-Version':'1'},
      status:200,
      payload:{ok:true,status:'alive',apiVersion:'1',features:{
        manualTrip:'client-side',discovery:'not-checked',events:'not-checked',location:'not-checked',
        weather:'not-checked',exchangeRates:'not-checked',pip:'not-checked',deviceSync:'not-checked',
      }},
    });
    const bad = await invoke(health, 'POST');
    assert.equal(bad.status,405);
    assert.equal(bad.headers.Allow,'GET');
    assert.deepEqual(bad.payload,{message:'GET required.'});
    assert.equal(fetches,0);
  } finally { globalThis.fetch = oldFetch; }
});

test('public Discover carries only explicit OpenStreetMap accommodation facilities', async () => {
 const originalFetch=globalThis.fetch;
 globalThis.fetch=async url=>{
  const query=new URL(url).searchParams.get('data');
  const row=(id,tags)=>({type:'node',id,lat:45.258,lon:5.475,tags});
  return Response.json({elements:query.includes('camp_site')?[
   row(1,{tourism:'camp_site',name:'A campsite',internet_access:'wlan',wheelchair:'limited',shower:'hot'}),
   row(2,{tourism:'hotel',name:'B hotel',internet_access:'no',wheelchair:'yes',shower:'no'}),
   row(3,{tourism:'hotel',name:'C hotel',internet_access:'yes'}),
  ]:[row(4,{tourism:'museum',name:'D museum',internet_access:'wlan'})]});
 };
 try {
  const search=(category)=>invoke(discover,'GET',{category,type:'attractions',lat:'45.258',lng:'5.475',radius:'3'});
  const result=await search('lodging');
  assert.equal(result.status,200);
  assert.deepEqual(result.payload.places.map(place=>place.accommodationFacilities),[
   {source:'OpenStreetMap',values:{wifi:'yes',shower:'yes'}},
   {source:'OpenStreetMap',values:{wifi:'no',wheelchair:'yes',shower:'no'}},
   undefined,
  ]);
  const culture=await search('culture');
  assert.equal(culture.status,200);
  assert.equal(culture.payload.places[0].accommodationFacilities,undefined);
 } finally {globalThis.fetch=originalFetch;}
});
