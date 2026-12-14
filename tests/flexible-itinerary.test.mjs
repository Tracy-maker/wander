import {test} from 'node:test';
import assert from 'node:assert/strict';
import {itineraryKey,saveItinerary,readItineraries,updateItinerary,buildStarterItinerary,validateItinerary,tripDate} from '../src/utils/pipItinerary.mjs';
import {addTripDay,removeTripDay,addTripStop,editTripStop,removeTripStop,moveTripStops} from '../src/utils/itineraryEditor.mjs';
import {readCloudTrips,saveTripToDevice,setCloudTrip} from '../src/utils/tripSync.mjs';
import {buildOfflineTrip} from '../src/utils/offlineItinerary.mjs';

const pinned={id:'park',name:'Royal Park',latitude:-37.7901,longitude:144.95};
const item=(title,place)=>({title,place,time:'10:00',category:'Activity',estimate:10});
const legacy={id:'legacy',createdAt:'2026-12-11T00:00:00Z',startDate:'2027-04-26',destination:'Melbourne',currency:'AUD',budget:500,
 conversation:[{role:'You',text:'Legacy chat only on the original device'}],days:[{items:[item('First walk',pinned)]},{items:[item('Keep this lunch')]}]};
function memory(rows=[]){
 const entries=new Map([[itineraryKey,JSON.stringify(rows)]]);
 return {getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v)};
}

test('legacy edits add 11 days and 12 stops, move without overwrites, and reopen',()=>{
 const offlineOnly={id:'unreadable',formatFromAnotherVersion:true};
 const other={...legacy,id:'safe',destination:'Geelong'};
 const storage=memory([legacy,offlineOnly,other]);
 const initial=readItineraries(storage)[0],one=initial.days[0].id,two=initial.days[1].id;
 assert.equal(initial.days[0].items[0].place.id,'park');
 const originalItemId=initial.days[0].items[0].id;
 const change=transform=>updateItinerary(storage,'legacy',old=>({days:transform(old.days)}));
 for(let i=0;i<9;i++)change(days=>addTripDay(days,'new-day-'+i));
 for(let i=0;i<11;i++)change(days=>addTripStop(days,one,item('Extra '+i),'new-stop-'+i));
 change(days=>editTripStop(days,one,'new-stop-1',{title:'Renamed',estimate:15}));
 change(days=>removeTripStop(days,one,'new-stop-2'));
 change(days=>moveTripStops(days,one,two,'new-stop-0'));
 change(days=>moveTripStops(days,one,two));
 const [plan,safe]=readItineraries(storage),raw=JSON.parse(storage.getItem(itineraryKey));
 assert.equal(plan.days.length,11);
 assert.equal(plan.days[0].items.length,0);
 assert.deepEqual(plan.days[1].items.slice(0,4).map(i=>i.title),['Keep this lunch','Extra 0','First walk','Renamed']);
 assert.equal(plan.days[1].items.length,12);
 assert.equal(plan.days[1].items[2].id,originalItemId);
 assert.deepEqual(plan.days[1].items[2].place,pinned);
 assert.equal(plan.days[1].items[3].estimate,15);
 assert.equal(tripDate(plan.startDate,10),'2027-05-06');
 assert.equal(safe.destination,'Geelong');
 assert.deepEqual(raw[1],offlineOnly);
 assert.deepEqual(raw[2],JSON.parse(JSON.stringify(other)));
 assert.deepEqual(raw[0].conversation,legacy.conversation);
 assert.throws(()=>change(days=>removeTripDay(days,two)),/changed/);
 assert.throws(()=>change(days=>removeTripDay(days,two,['stale-stop'])),/changed/);
 const confirmed=removeTripDay(plan.days,two,plan.days[1].items.map(stop=>stop.id));
 assert.equal(confirmed.length,10);
 assert.equal(confirmed.some(day=>day.id===two),false);
 change(days=>removeTripDay(days,one));
 assert.equal(readItineraries(storage)[0].days[0].id,two);
 assert.equal(readItineraries(storage)[0].days[0].items.length,12);
});

test('empty days and long trips work in portable sync and offline exports without sending chat',()=>{
 const storage=memory([legacy]),other=memory();
 let copy=updateItinerary(storage,'legacy',old=>({days:addTripDay(old.days,'rest')}));
 copy=updateItinerary(storage,'legacy',old=>({days:moveTripStops(old.days,old.days[0].id,old.days[1].id)}));
 for(let i=3;i<11;i++)copy=updateItinerary(storage,'legacy',old=>({days:addTripDay(old.days)}));
 const payload=setCloudTrip({revision:0,trips:[]},copy)[0];
 assert.equal(Object.hasOwn(payload,'conversation'),false);
 saveTripToDevice(other,readCloudTrips({schema:1,revision:1,trips:[payload]}).trips[0]);
 const synced=readItineraries(other)[0];
 assert.equal(synced.days[0].items.length,0);
 assert.equal(synced.days.length,11);
 assert.deepEqual(synced.days[1].items[1].place,pinned);
 assert.deepEqual(synced.days,copy.days);
 assert.deepEqual(readItineraries(storage)[0].conversation,legacy.conversation);
 const {html}=buildOfflineTrip(synced);
 assert.match(html,/No stops planned/);
 assert.match(html,/Offline stop overview/);
 assert.match(html,/Day 11/);
 assert.match(html,/First walk/);
 assert.doesNotMatch(html,/Legacy chat/);
});

test('no newly saved chat; provider-only validation still rejects empty, long and overfull drafts',()=>{
 const storage=memory(),plan=saveItinerary(storage,legacy);
 assert.equal(Object.hasOwn(JSON.parse(storage.getItem(itineraryKey))[0],'conversation'),false);
 assert.deepEqual(readItineraries(storage)[0].conversation,[]);
 assert.equal(plan.days[0].items[0].place,undefined);
 const editable=buildStarterItinerary({destination:'Melbourne',startDate:'2027-04-26',days:25,currency:'AUD',budget:100});
 assert.equal(editable.days.length,25);
 assert.throws(()=>validateItinerary({...legacy,days:[{items:[]}]}),/Invalid day/);
 assert.throws(()=>validateItinerary({...legacy,days:Array.from({length:15},()=>legacy.days[0])}),/Invalid itinerary/);
 assert.throws(()=>validateItinerary({...legacy,days:[{items:Array.from({length:13},()=>item('Stop'))}]}),/Invalid day/);
 assert.throws(()=>removeTripDay(editable.days.slice(0,1),editable.days[0].id),/one day/);
 const corrupted=memory();
 corrupted.setItem(itineraryKey,'broken-json');
 assert.throws(()=>saveItinerary(corrupted,editable),/No changes were made/);
 assert.equal(corrupted.getItem(itineraryKey),'broken-json');
});
