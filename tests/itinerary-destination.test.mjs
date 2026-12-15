import test from 'node:test';
import assert from 'node:assert/strict';
import {destinationCountry,destinationPlaceResults,destinationSavedEvents,destinationSavedPlaces,exactDestinationCity,isSavedTripCity,readRememberedTripCity,savedTripCityKey,resolveSavedTripCity,searchDestinationPlaces} from '../src/utils/itineraryDestination.ts';
import {eventItem} from '../src/utils/tripPlan.mjs';
const tokyo={id:'tokyo',name:'Sensō-ji',latitude:35.7148,longitude:139.7967};
const paris={id:'paris',name:'Louvre',latitude:48.8606,longitude:2.3376};
const china={id:'beijing',name:'Forbidden City',latitude:39.9163,longitude:116.3972};
const melbourne={id:'melbourne',name:'Queen Victoria Market',latitude:-37.8076,longitude:144.9569};
const data=[melbourne,china,paris,tokyo,
 {id:'delhi',name:'India Gate',latitude:28.6129,longitude:77.2295},
 {id:'singapore',name:'Gardens by the Bay',latitude:1.2816,longitude:103.8636},
 {id:'kl',name:'Petronas Towers',latitude:3.1579,longitude:101.7117},{id:'unknown',name:'No pin'}];
test('favorites are selected by the trip city, across Japan, France, China and Australia',()=>{
 for(const [label,id] of [['Tokyo, Japan','tokyo'],['Paris, France','paris'],['Beijing, China','beijing'],['Melbourne','melbourne'],['Delhi, India','delhi'],['Singapore','singapore'],['Kuala Lumpur, Malaysia','kl']]){
  assert.deepEqual(destinationSavedPlaces(exactDestinationCity(label),data).map(p=>p.id),[id],label);
 }
 assert.deepEqual(destinationSavedPlaces(exactDestinationCity('东京'),data).map(p=>p.id),['tokyo']);
 for(const [country,code] of [['Japan','JP'],['中国','CN'],['France','FR'],['Malaysia','MY']]){
  assert.equal(destinationCountry(country),code);
  assert.equal(exactDestinationCity(country),null);
 }
 assert.equal(exactDestinationCity('Paris, Texas'),null);
 assert.deepEqual(destinationSavedPlaces({name:'Kuala Lumpur',zone:'Asia/Kuala_Lumpur',country:'MY',lat:3.14,lng:101.69},data).map(p=>p.id),['kl']);
 assert.deepEqual(destinationSavedPlaces(null,data),[]);
});
test('saved events with no map pin match the itinerary city and not similar names',()=>{
 const catalogTokyo={name:'Tokyo',country:'JP'};
 const texas={name:'Paris, Texas, United States',country:'US'};
 const event={id:'festival',title:'Festival',start:'2026-12-18'};
 const saved=[eventItem(event,catalogTokyo),eventItem({...event,id:'paris-tx'},texas)];
 assert.deepEqual(destinationSavedEvents(exactDestinationCity('Tokyo, Japan'),saved).map(e=>e.id),['event:festival']);
 assert.deepEqual(destinationSavedEvents(exactDestinationCity('Paris, France'),saved),[]);
 assert.deepEqual(destinationSavedEvents({...texas,zone:'America/Chicago',lat:33.66,lng:-95.56},saved).map(e=>e.id),['event:paris-tx']);
 assert.deepEqual(destinationSavedEvents({...texas,name:'Paris, Tennessee, United States',zone:'America/Chicago',lat:36.30,lng:-88.32},saved),[]);
});
test('named place results must be near the selected city and country, and search does not set pins',async()=>{
 const city=exactDestinationCity('Tokyo');
 const row=(p,id,c)=>({geometry:{type:'Point',coordinates:[p.longitude,p.latitude]},properties:{osm_type:'N',osm_id:id,name:p.name,countrycode:c}});
 const body={features:[row(paris,1,'FR'),row(tokyo,2,'JP'),row(tokyo,3,'AU'),row(tokyo,2,'JP'),row(melbourne,4,'AU')]};
 assert.deepEqual(destinationPlaceResults(body,city).map(p=>p.name),['Sensō-ji']);
 const results=await searchDestinationPlaces('Sensō-ji',city,new AbortController().signal,async url=>{
  const p=new URL(url).searchParams;
  assert.equal(p.get('q'),'Sensō-ji Tokyo');
  assert.equal(Number(p.get('lat')),city.lat);
  return Response.json(body);
 });
 assert.deepEqual(results.map(p=>p.id),['itinerary-photon:N:2']);
});

test('resolving a saved city ignores closer or same-country false matches and will not guess between exact names',async()=>{
 const name='Fictional City';
 const intended={name,admin1:'Region A',country:'Indonesia',country_code:'ID',timezone:'Asia/Jakarta',latitude:-6.1754,longitude:106.8272};
 const wrongName={...intended,name:'Another City'};
 const otherRegion={...intended,admin1:'Region B',latitude:-7.15};
 const wrongCountry={...intended,country:'Australia',country_code:'AU',timezone:'Australia/Melbourne',latitude:-37.8};
 const mock=async url=>{
  assert.equal(new URL(url).searchParams.get('name'),name);
  return new Response(JSON.stringify({results:[wrongName,otherRegion,wrongCountry,intended]}));
 };
 const signal=new AbortController().signal;
 const resolved=await resolveSavedTripCity(name+', Region A, Indonesia',signal,mock);
 assert.equal(resolved?.lat,intended.latitude);
 assert.equal(await resolveSavedTripCity(name+', Indonesia',signal,mock),null);
 assert.equal(await resolveSavedTripCity('Indonesia',signal,()=>assert.fail('country-only resolution must not geocode')),null);
 assert.equal(isSavedTripCity('Indonesia',resolved,true),true,'legacy trip may deliberately confirm a city in its saved country');
 assert.equal(isSavedTripCity('Australia',resolved,true),false);
});

test('remembered city survives the device cache, rejects wrong-country entries and uses the scoped session fallback',()=>{
 const id='trip-a',key=savedTripCityKey(id),destination='Indonesia';
 const jakarta={name:'Jakarta, Indonesia',country:'ID',zone:'Asia/Jakarta',lat:-6.17,lng:106.83};
 const item=(city)=>({getItem(k){return k===key?JSON.stringify({destination,city}):null;}});
 const wrong=item({name:'Melbourne, Australia',country:'AU',zone:'Australia/Melbourne',lat:-37.8,lng:145});
 assert.equal(readRememberedTripCity(id,destination,item(jakarta))?.country,'ID');
 assert.equal(readRememberedTripCity(id,destination,wrong,item(jakarta))?.country,'ID');
 assert.equal(readRememberedTripCity(id,'Australia',item(jakarta)),null);
 assert.equal(readRememberedTripCity('different-trip',destination,item(jakarta)),null);
});
