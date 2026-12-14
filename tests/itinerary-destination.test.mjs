import test from 'node:test';
import assert from 'node:assert/strict';
import {destinationCountry,destinationPlaceResults,destinationSavedEvents,destinationSavedPlaces,exactDestinationCity,searchDestinationPlaces} from '../src/utils/itineraryDestination.ts';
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
