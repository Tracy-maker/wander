import {test} from 'node:test';
import assert from 'node:assert/strict';
import {accommodationFavorite,isAccommodationFavorite,matchingLegacyAccommodation,placeItem,parseStoredTrip,emptyTrip,toggleSaved,canPlan,addStop} from '../src/utils/tripPlan.mjs';
import {destinationSavedPlaces,exactDestinationCity} from '../src/utils/itineraryDestination.ts';
import {favoriteTripEntry} from '../src/utils/favoriteTripEntry.ts';
import {favoriteTripDay,matchDraftStopFavorites} from '../src/utils/itineraryFavorites.ts';
import {tripCandidates} from '../src/utils/pipFillTrip.ts';
import {readDeviceBackup,encodeDeviceBackup,parseDeviceBackup,restoreDeviceBackup} from '../src/utils/deviceBackup.mjs';
const city=exactDestinationCity('Tokyo, Japan')!;
const place={id:'osm:N:424',name:'Example hotel',address:'Example street, Tokyo, Japan',latitude:35.6763,longitude:139.6504,officialWebsite:'https://example.org/',admission:'free'};
const legacy=placeItem(place,'attraction',{name:'Tokyo',country:'JP'})!;
const hotel=accommodationFavorite(place,{name:'Tokyo',country:'JP'})!;
const asStorage=(map:Map<string,string>)=>({get length(){return map.size;},key:(i:number)=>[...map.keys()][i]??null,getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);},removeItem:(k:string)=>{map.delete(k);}});
const sight=placeItem({...place,id:'osm:N:425',name:'Example museum'},'attraction',{name:'Tokyo',country:'JP'})!;
const food=placeItem({...place,id:'osm:N:426',name:'Example café'},'food',{name:'Tokyo',country:'JP'})!;

test('accommodation Favorites use compatible wire shape, do not infer a price, survive v1 roundtrip',()=>{
 assert.equal(hotel.kind,'attraction');assert.equal(hotel.id,'accommodation:osm:N:424');assert.equal(hotel.admission,'unknown');
 assert.equal(isAccommodationFavorite(hotel),true);assert.equal(isAccommodationFavorite(legacy),false);
 const state=toggleSaved(toggleSaved(emptyTrip(),hotel),sight);
 assert.deepEqual(parseStoredTrip(JSON.stringify(state)).trip.saved,[hotel,sight]);
 const map=new Map([['wanderwhiz.trip.v1',JSON.stringify(state)]]),
 source=asStorage(map);
 const copy=encodeDeviceBackup(readDeviceBackup(source));
 const saved=new Map<string,string>();
 restoreDeviceBackup(asStorage(saved),parseDeviceBackup(copy));
 assert.deepEqual(parseStoredTrip(saved.get('wanderwhiz.trip.v1')??null).trip.saved,[hotel,sight]);
 assert.equal(canPlan(hotel,'2030-01-01'),false);assert.equal(addStop(state,'2030-01-01',hotel.id),state);
 assert.ok(canPlan(sight,'2030-01-01'));
});
test('only a re-observed exact legacy provider place prevents duplicate accommodation save; no name-only migration',()=>{
 assert.equal(matchingLegacyAccommodation([legacy],hotel),legacy);
 assert.equal(matchingLegacyAccommodation([{...legacy,id:'attraction:other'}],hotel),undefined);
 assert.equal(matchingLegacyAccommodation([{...legacy,latitude:34}],hotel),undefined);
 assert.equal(matchingLegacyAccommodation([{...legacy,city:{name:'Tokyo',country:'US'}}],hotel),undefined);
 assert.equal(matchingLegacyAccommodation([{...legacy,name:'Another hotel'}],hotel),undefined);
 const untagged={...legacy,name:'The Hotel at the Museum'};
 assert.equal(isAccommodationFavorite(untagged),false);
});
test('marked stays cannot become route-free sightseeing or Pip draft candidates; normal food/sights unchanged',()=>{
 const favorites=[hotel,sight,food];
 assert.deepEqual(destinationSavedPlaces(city,favorites).map(x=>x.id),[sight.id,food.id]);
 const group={key:'city:tokyo:JP',name:'Tokyo',label:'Tokyo',country:'JP',places:favorites};
 assert.deepEqual(favoriteTripEntry(group)?.places.map(x=>x.id),[sight.id,food.id]);
 const unknown={...group,name:'Riverside',country:'CA'};
 assert.deepEqual(favoriteTripEntry(unknown)?.places.map(x=>x.id),[sight.id,food.id]);
 assert.deepEqual(tripCandidates(city,favorites,[],[]).map(x=>x.id),[sight.id,food.id]);
 const draft={destination:'Tokyo, Japan',days:[{items:[{title:hotel.name},{title:sight.name}]}]} as never;
 const matched=matchDraftStopFavorites(draft,favorites);
 assert.equal(matched.days[0].items[0].place,undefined);
 assert.equal(matched.days[0].items[1].place?.id,sight.id);
 const plan={id:'tokyo-trip',destination:'Tokyo, Japan',startDate:'2030-01-01',days:[{id:'day1',items:[]}]} as never;
 assert.equal(favoriteTripDay(plan,hotel,city),null);
 assert.equal(favoriteTripDay(plan,sight,city),'2030-01-01');
});
