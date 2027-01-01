import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildStarterItinerary,readItineraries,saveItinerary,updateItinerary} from '../src/utils/pipItinerary.mjs';
import {addTripStop,editTripStop,moveTripStops} from '../src/utils/itineraryEditor.mjs';
import {applyTripFill,fillSnapshot,fillTripDraft,tripCandidates} from '../src/utils/pipFillTrip.ts';

const startDate='2031-02-16';
const arrival={date:startDate,departureDate:'2031-02-15',time:'15:30',planThatDay:true};
const makeTrip=(extraArrival={})=>({...buildStarterItinerary({
  destination:'Dalian, China',departureCity:'Osaka, Japan',startDate,days:2,currency:'CNY',budget:0,
 }),arrival:{...arrival,...extraArrival}});
const stop=(title,time)=>({title,time,estimate:null,category:'Sightseeing'});
function memory(rows=[]){
 let value=JSON.stringify(rows);
 return {getItem:key=>key?.startsWith('wander.trip.lifecycle.v1.')?null:value,setItem:(_key,next)=>{value=next;}};
}

test('changing a saved arrival date requires a new confirmation and writes it with the date atomically',()=>{
 const other={id:'osaka',destination:'Osaka, Japan',currency:'JPY',budget:0,startDate:'2031-02-14',days:[{items:[]},{items:[]}]};
 const storage=memory([other]);
 const saved=saveItinerary(storage,makeTrip());
 const before=storage.getItem();
 assert.throws(()=>updateItinerary(storage,saved.id,{startDate:'2031-02-18'}),/confirm the arrival details/i);
 assert.throws(()=>updateItinerary(storage,saved.id,{arrival:undefined}),/arrival details could not be confirmed/i);
 assert.equal(storage.getItem(),before);
 const confirmed={date:'2031-02-18',departureDate:'2031-02-17',time:'17:15',planThatDay:true};
 updateItinerary(storage,saved.id,{startDate:confirmed.date,arrival:confirmed});
 assert.deepEqual(readItineraries(storage)[0].arrival,confirmed);
 assert.equal(readItineraries(storage)[0].startDate,confirmed.date);
 assert.deepEqual(JSON.parse(storage.getItem())[1],other);
});

test('new, edited and moved timed stops respect arrival without overwriting any day',()=>{
 const storage=memory();
 const trip=makeTrip();
 const [first,second]=trip.days;
 const saved=saveItinerary(storage,{...trip,days:addTripStop(trip.days,second.id,stop('Morning park','10:00'),'early')});
 const write=transform=>updateItinerary(storage,saved.id,current=>({days:transform(current.days)}));
 const before=storage.getItem();
 assert.throws(()=>write(days=>addTripStop(days,first.id,stop('Early museum','14:45'))),/before arrival at 15:30/);
 assert.throws(()=>write(days=>addTripStop(days,first.id,stop('Approximate time','Early afternoon'))),/exact local time/);
 assert.throws(()=>write(days=>moveTripStops(days,second.id,first.id,'early')),/before arrival at 15:30/);
 assert.equal(storage.getItem(),before);
 write(days=>addTripStop(days,first.id,stop('Later museum','16:00–17:00'),'later'));
 assert.throws(()=>write(days=>editTripStop(days,first.id,'later',{time:'15:00–16:00'})),/before arrival at 15:30/);
 const edited=write(days=>editTripStop(days,first.id,'later',{time:'15:30'}));
 assert.equal(edited.days[0].items[0].time,'15:30');
 assert.throws(()=>updateItinerary(storage,saved.id,{arrival:{...arrival,time:'16:00'}}),/before arrival at 16:00/);
 assert.deepEqual(edited.days[1].items,saved.days[1].items);
});

test('an open arrival day rejects even untimed moves, but previous invalid legacy stops can be moved away',()=>{
 const trip=makeTrip({planThatDay:false});
 const [first,second]=trip.days;
 const storage=memory();
 assert.throws(()=>saveItinerary(storage,{...trip,days:addTripStop(trip.days,first.id,stop('A sight',''))}),/left open/);
 const saved=saveItinerary(storage,{...trip,days:addTripStop(trip.days,second.id,stop('Open afternoon',''),'move-me')});
 const original=storage.getItem();
 assert.throws(()=>updateItinerary(storage,saved.id,current=>({days:moveTripStops(current.days,second.id,first.id,'move-me')})),/left open/);
 assert.equal(storage.getItem(),original);
 const legacy={...saved,days:addTripStop(saved.days,first.id,stop('Old arrival sight','Morning'),'legacy')};
 const legacyStorage=memory([legacy]);
 updateItinerary(legacyStorage,saved.id,{name:'Name only'});
 const fixed=updateItinerary(legacyStorage,saved.id,current=>({days:moveTripStops(current.days,first.id,second.id,'legacy')}));
 assert.deepEqual(fixed.days.map(d=>d.items.map(s=>s.id)),[[],['move-me','legacy']]);
});

test('Pip classifies meals by when the traveler can eat and rejects early entries at apply time',()=>{
 const city={lat:38.914,lng:121.615};
 const listing=(name,kind)=>({id:name,name,latitude:city.lat,longitude:city.lng,kind,hours:'24/7',source:'Test listing'});
 const catalog=tripCandidates(city,[],[listing('Park','park')],[listing('Restaurant','restaurant')]);
 const storage=memory();
 const saved=saveItinerary(storage,makeTrip({time:'11:50'}));
 const [first]=fillTripDraft(saved,city,catalog,'balanced',true,0,'',true);
 assert.deepEqual(first.slots.map(s=>[s.label,s.activity.time]),[['Lunch','12:50–13:50'],['Afternoon','14:30–15:30']]);
 assert.equal(first.slots[0].activity.title,'Restaurant');
 const forged={...first.slots[0],activity:{...first.slots[0].activity,time:'11:20'}};
 assert.throws(()=>applyTripFill(saved,fillSnapshot(saved),[forged]),/before arrival at 11:50/);
 assert.ok(applyTripFill(saved,fillSnapshot(saved),first.slots)[0].items.every(item=>item.time>='12:50'));
 const late=saveItinerary(storage,makeTrip({time:'21:45'}));
 assert.deepEqual(fillTripDraft(late,city,catalog,'balanced',true,0,'',true)[0].slots,[]);
});
