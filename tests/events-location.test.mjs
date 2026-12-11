import test from 'node:test';
import assert from 'node:assert/strict';
import {cityGuide} from '../server/cityGuide.mjs';
import {fetchLocalEventCity} from '../src/utils/eventCities.mjs';

test('Events resolves global city and timezone using only coarse consented coordinates', async()=>{
 const calls=[];
 const city=await fetchLocalEventCity({latitude:61.4978,longitude:23.761},undefined,async url=>{
  assert.equal(url,'/api/city-guide?mode=local&lat=61.50&lng=23.76');
  const request=new URL(url,'https://wander.example');
  return Response.json(await cityGuide(Object.fromEntries(request.searchParams),{fetchImpl:async provider=>{
   const u=new URL(provider);calls.push(u);
   if(u.hostname==='photon.komoot.io')return Response.json({features:[
    {geometry:{coordinates:[144.96,-37.81]},properties:{city:'Melbourne',countrycode:'AU'}},
    {geometry:{coordinates:[23.761,61.4978]},properties:{city:'Tampere',name:'Museum',countrycode:'FI'}},
   ]});
   return Response.json({timezone:'Europe/Helsinki'});
  }}));
 });
 assert.deepEqual(city,{lat:61.5,lng:23.76,name:'Tampere',zone:'Europe/Helsinki',country:'FI'});
 assert.equal(calls[0].searchParams.get('lat'),'61.50');
 assert.equal(calls[1].searchParams.get('timezone'),'auto');
 assert.equal(calls[1].searchParams.get('latitude'),'61.50');
});

test('Events does not guess when locality is missing, too far away, or timezone is invalid', async()=>{
 const fixture=(feature,zone='Asia/Kolkata')=>async url=>Response.json(url.includes('photon')
  ?{features:[feature]}:{timezone:zone});
 const result=await cityGuide({mode:'local',lat:17.38,lng:78.49},{fetchImpl:fixture(
  {geometry:{coordinates:[78.49,17.38]},properties:{name:'A stadium',osm_value:'stadium',countrycode:'IN'}},
 )});
 assert.deepEqual(result,{city:null});
 const wrongZone=await cityGuide({mode:'local',lat:17.39,lng:78.49},{fetchImpl:fixture(
  {geometry:{coordinates:[78.49,17.39]},properties:{name:'Hyderabad',osm_value:'city',countrycode:'IN'}},'not-a-timezone',
 )});
 assert.deepEqual(wrongZone,{city:null});
 await assert.rejects(cityGuide({mode:'local',lat:91,lng:0}),e=>e.status===400);
});
