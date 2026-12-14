import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyTripFill,fillSnapshot,fillTripDraft,tripCandidates} from '../src/utils/pipFillTrip.ts';
const city={lat:38.914,lng:121.6147};
const sight=(id,props={})=>({id,name:id,latitude:38.915,longitude:121.616,source:'Map listings',kind:'park',...props});
const plan={id:'test',destination:'Dalian',startDate:'2031-04-01',days:[{id:'a',day:1,items:[]},{id:'b',day:2,items:[]}]};
test('drafts use attributable same-city places, distribute scarcity, and never invent an address',()=>{
 const rows=tripCandidates(city,[],[sight('Beach'),sight('Garden'),sight('Remote',{latitude:40}),sight('No source',{source:''})],[]);
 const days=fillTripDraft(plan,city,rows,'balanced',false);
 assert.deepEqual(days.map(d=>d.slots.filter(s=>s.activity.place).map(s=>s.activity.title)),[['Beach'],['Garden']]);
 assert.ok(days.every(d=>d.slots.some(s=>s.activity.title==='Lunch break'&&!s.activity.place)));
 assert.deepEqual(plan.days.map(d=>d.items.length),[0,0]);
});
test('time and trip revision guards preserve confirmed stops and never apply a stale draft',()=>{
 const current={...plan,days:[{...plan.days[0],items:[{id:'reservation',title:'Keep this',time:'12:30',category:'Food',estimate:null}]},plan.days[1]]};
 const draft=fillTripDraft(current,city,tripCandidates(city,[],[sight('Garden')],[]),'full',true);
 assert.equal(draft[0].slots.some(s=>s.activity.time==='12:30'),false);
 const selected=draft[0].slots;
 assert.throws(()=>applyTripFill({...current,startDate:'2031-04-02'},fillSnapshot(current),selected),/trip changed/i);
 assert.throws(()=>applyTripFill({...current,budgetIntent:'free'},fillSnapshot(current),selected),/trip changed/i);
 assert.throws(()=>applyTripFill({...current,id:'unrelated'},fillSnapshot(current),selected),/trip changed/i);
 const next=applyTripFill(current,fillSnapshot(current),selected);
 assert.deepEqual(next[0].items.find(s=>s.id==='reservation'),current.days[0].items[0]);
 assert.deepEqual(next[1],current.days[1]);
});
test('no-spending draft does not recommend unverified admission or named restaurants',()=>{
 const rows=tripCandidates(city,[sight('Free favorite',{admission:'free'})],[sight('Free',{admission:'free'}),sight('Paid',{admission:'paid'})],[sight('Dinner',{kind:'restaurant',rating:4.8})]);
 const days=fillTripDraft({...plan,budgetIntent:'free'},city,rows,'relaxed',false);
 assert.deepEqual(days.flatMap(d=>d.slots).filter(s=>s.activity.place).map(s=>s.activity.title),['Free favorite','Free']);
});

test('a booked time range is not open time in either draft or save',()=>{
 const booking={id:'booked',title:'Booked museum',time:'10:00–15:00',category:'Sightseeing',estimate:null};
 const current={...plan,days:[{...plan.days[0],items:[booking]},plan.days[1]]};
 const catalog=tripCandidates(city,[],[sight('Garden'),sight('Tower')],[sight('Bistro',{kind:'restaurant',rating:4.6})]);
 const [first,second]=fillTripDraft(current,city,catalog,'full',true);
 for(const time of ['10:00','11:30','12:30','14:30']){
  assert.equal(first.slots.some(slot=>slot.activity.time===time),false);
 }
 assert.ok(first.slots.some(slot=>slot.activity.time==='18:30'));
 assert.ok(second.slots.some(slot=>slot.activity.time==='12:30'));
 const forged={...second.slots.find(slot=>slot.activity.time==='12:30'),dayId:'a'};
 assert.throws(()=>applyTripFill(current,fillSnapshot(current),[forged]),/overlaps/);
 assert.deepEqual(applyTripFill(current,fillSnapshot(current),first.slots)[0].items.find(item=>item.id===booking.id),booking);
});
