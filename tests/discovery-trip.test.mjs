import test from 'node:test';
import assert from 'node:assert/strict';
import {discoveryTripDays,discoveryTripStarter,discoveryTripActivity,addDiscoveryTripStop,tripDiscoveryLink,discoveryTripReturn} from '../src/utils/discoveryTrip.mjs';
import {buildStarterItinerary,readItineraries,saveItinerary} from '../src/utils/pipItinerary.mjs';
import {eventItem,placeItem} from '../src/utils/tripPlan.mjs';
const tokyo={name:'Tokyo',country:'JP',lat:35.68,lng:139.77};
const melbourne={name:'Melbourne',country:'AU',lat:-37.81,lng:144.96};
const place=placeItem({id:'ssj',name:'Sensō-ji',latitude:35.715,longitude:139.79},'attraction');
const listed=eventItem({id:'exhibition',title:'Weekend exhibition',start:'2026-12-17',end:'2026-12-18',cost:'paid'},tokyo);
function plans(){
 const values=new Map();
 const storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
 const tokyoPlan=saveItinerary(storage,buildStarterItinerary({destination:'Tokyo, Japan',startDate:'2026-12-16',days:3,currency:'JPY',budget:0}));
 const melbournePlan=saveItinerary(storage,buildStarterItinerary({destination:'Melbourne',startDate:'2026-12-16',days:3,currency:'AUD',budget:0}));
 return {storage,tokyoPlan,melbournePlan};
}
test('Explore never changes a trip while browsing, and an explicit add changes just one selected matching day',()=>{
 const {storage,tokyoPlan,melbournePlan}=plans();
 const before=readItineraries(storage);
 assert.equal(discoveryTripDays(before,place,melbourne).length,0);
 const rows=discoveryTripDays(before,place,tokyo);
 assert.equal(rows.length,3);
 assert.ok(rows.every(row=>row.tripId===tokyoPlan.id));
 assert.deepEqual(readItineraries(storage),before);
 const added=addDiscoveryTripStop(storage,rows[1],place,tokyo);
 assert.equal(added.destination,'Tokyo, Japan');
 assert.equal(added.days[0].items.length,0);
 assert.deepEqual(added.days[1].items[0].place,{id:place.id,name:'Sensō-ji',latitude:35.715,longitude:139.79});
 assert.throws(()=>addDiscoveryTripStop(storage,rows[1],place,tokyo),/no longer available/);
 assert.deepEqual(readItineraries(storage).find(plan=>plan.id===melbournePlan.id),before.find(plan=>plan.id===melbournePlan.id));
});
test('An Event is only added on the chosen listing date and never gains a made-up venue location or price',()=>{
 const {storage,tokyoPlan}=plans(),before=readItineraries(storage);
 assert.deepEqual(discoveryTripDays(before,listed,tokyo,'2026-12-16'),[]);
 const rows=discoveryTripDays(before,listed,tokyo,'2026-12-17');
 assert.equal(rows.length,1);assert.equal(rows[0].tripId,tokyoPlan.id);
 const trip=addDiscoveryTripStop(storage,rows[0],listed,tokyo,'2026-12-17');
 assert.equal(trip.days[1].items[0].category,'Event');
 assert.equal(trip.days[1].items[0].place,undefined);
 assert.equal(trip.days[1].items[0].estimate,null);
 assert.deepEqual(discoveryTripDays(readItineraries(storage),listed,tokyo,'2026-12-17'),[]);
});
test('Trip context URLs preserve the selected day and disallow arbitrary return destinations',()=>{
 const url=new URL(tripDiscoveryLink('/weather',tokyo,'2026-12-17','tokyo_test:1'),'https://example.com');
 assert.equal(url.pathname,'/weather');
 assert.equal(url.searchParams.get('destination'),'Tokyo');
 assert.equal(discoveryTripReturn(url.searchParams),'/trip/pip/tokyo_test%3A1?date=2026-12-17');
 assert.equal(discoveryTripReturn(new URLSearchParams('trip=../../admin&date=2026-12-17')),null);
 assert.equal(discoveryTripReturn(new URLSearchParams('trip=test&date=2026-02-31')),null);
});


test('Explore starter trusts a named nearby city and preserves the exact stop; unnamed and distant places are not guessed',()=>{
 const form=discoveryTripStarter({item:place,location:{...tokyo,name:'Tokyo, Japan'},returnTo:'/attractions?view=food'});
 assert.equal(form?.destination,'Tokyo, Japan');
 assert.equal(form?.city?.country,'JP');
 assert.deepEqual(discoveryTripActivity(form.item).place,{id:place.id,name:place.name,latitude:35.715,longitude:139.79});
 assert.equal(form.returnTo,'/attractions?view=food');
 assert.equal(discoveryTripStarter({item:place,location:{...tokyo,name:'Current location'}}),null);
 assert.equal(discoveryTripStarter({item:place,location:{...tokyo,name:'Map area'}}),null);
 assert.equal(discoveryTripStarter({item:place,location:{...tokyo,name:'35.68, 139.77'}}),null);
 assert.equal(discoveryTripStarter({item:place,location:melbourne}),null);
 assert.equal(discoveryTripStarter({item:place,location:{...melbourne,name:'Tokyo'}}),null);
 assert.equal(discoveryTripStarter({item:place,location:tokyo,returnTo:'//other.example'}).returnTo,'/attractions');
});

test('starter event handoff accepts only listed dates and keeps a coordinate-less listing off the map',()=>{
 const event={...listed,end:'2026-12-19',listedDates:['2026-12-17','2026-12-19']};
 assert.equal(discoveryTripStarter({item:event,location:tokyo}),null);
 assert.equal(discoveryTripStarter({item:event,location:tokyo,eventDate:'2026-12-18'}),null);
 const confirmed=discoveryTripStarter({item:event,location:tokyo,eventDate:'2026-12-19'});
 assert.equal(confirmed?.eventDate,'2026-12-19');
 const activity=discoveryTripActivity(confirmed.item);
 assert.equal(activity.category,'Event');
 assert.deepEqual(activity.eventListing.listedDates,['2026-12-17','2026-12-19']);
 assert.equal(activity.place,undefined);
});
