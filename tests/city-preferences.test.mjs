import {test} from 'node:test';
import assert from 'node:assert/strict';
import {WORLD_CITIES,clock} from '../src/utils/worldTime.mjs';
import {defaultPreferences,sanitizePreferences,updatePreferences,findClockCities,MAX_FAVORITES} from '../src/utils/cityPreferences.mjs';
test('new or invalid preferences never imply a home city, including when the device zone has a known city',()=>{
 for(const zone of ['Australia/Sydney','America/Phoenix','UTC']){
  const preferences=defaultPreferences(zone);
  assert.equal(preferences.home,null);
  assert.equal(preferences.favorites.length,MAX_FAVORITES);
  assert.equal(sanitizePreferences({home:{zone:'invalid'},favorites:[null,{zone:'invalid'}]},zone).home,null);
 }
});
test('explicit home and three favorites persist safely and can return to local time without losing favorites',()=>{
 let p=defaultPreferences();
 for(const city of WORLD_CITIES)p=updatePreferences(p,city,'add');
 assert.equal(p.favorites.length,MAX_FAVORITES);
 const home=p.favorites[0];
 p=updatePreferences(p,home,'home');
 assert.equal(p.home.name,home.name);
 assert.equal(p.favorites.length,2);
 assert.equal(updatePreferences(p,p.home,'add'),p);
 assert.deepEqual(sanitizePreferences(JSON.parse(JSON.stringify(p))),p);
 const local=updatePreferences(p,null,'local');
 assert.equal(local.home,null);
 assert.deepEqual(local.favorites,p.favorites);
 assert.deepEqual(sanitizePreferences(JSON.parse(JSON.stringify(local))),local);
});
test('remote clock city uses provider IANA zone and rejects invalid time zones',async t=>{t.mock.method(globalThis,'fetch',async url=>new URL(url).searchParams.get('name')==='Tokyo'?Response.json({results:[]}):Response.json({results:[{name:'Rome',country:'Italy',latitude:41.9,longitude:12.5,timezone:'Europe/Rome'},{name:'Bad',latitude:1,longitude:2,timezone:'bogus'}]}));const cities=await findClockCities('Rome');assert.equal(cities.length,1);assert.equal(clock(new Date('2026-12-06T00:00:00Z'),cities[0].zone).time,'01:00:00');assert.equal((await findClockCities('Tokyo'))[0].zone,'Asia/Tokyo');});

test('legacy clock favorites are preserved without allowing additional favorites',()=>{
 const home=WORLD_CITIES.find(c=>c.name==='Melbourne');
 const other=WORLD_CITIES.filter(c=>c.name!==home.name).slice(0,7);
 const saved=sanitizePreferences({home,favorites:other.slice(0,6)},home.zone);
 assert.equal(saved.favorites.length,6);
 assert.equal(updatePreferences(saved,other[6],'add'),saved);
 const removed=updatePreferences(saved,other[0],'remove');
 assert.equal(removed.favorites.length,5);
 assert.equal(removed.favorites[0].name,other[1].name);
});

test('home city counts toward the three-clock limit while older saved favorites stay available',async()=>{
 const {availableFavoriteClocks}=await import('../src/utils/cityPreferences.mjs');
 const p=defaultPreferences();
 const home={name:'Osaka',zone:'Asia/Tokyo',lat:34.6937,lng:135.5023};
 const chosen=updatePreferences(p,home,'home');
 assert.equal(availableFavoriteClocks(chosen),2);
 assert.deepEqual(chosen.favorites,p.favorites);
 const allowed=updatePreferences(chosen,p.favorites[1],'remove');
 const londonRemoved=updatePreferences(allowed,p.favorites[0],'remove');
 const next=updatePreferences(londonRemoved,{name:'Oslo',zone:'Europe/Oslo',lat:59.9,lng:10.7},'add');
 assert.equal(next.favorites.length,2);
 assert.equal(updatePreferences(next,{name:'Paris',zone:'Europe/Paris',lat:48.86,lng:2.35},'add'),next);
});
