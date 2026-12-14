import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewDayTimeConflicts,reviewRemainingStopReplacement} from '../src/utils/itineraryEditor.mjs';

const point=(id,name,latitude=34.69,longitude=135.51)=>({id,name,latitude,longitude});
const stop=(id,time,fields={})=>({id,title:id,time,category:'Sightseeing',estimate:5,...fields});
const day={id:'day-osaka',day:1,items:[stop('morning','09:00–11:00'),stop('river','14:00–15:00',{title:'River walk',place:point('river-local','River walk')}),
 stop('tea','15:00–16:00'),stop('later','After dinner')]};
const otherDay={id:'day-next',day:2,items:[stop('other-stop','14:00')]};
const plan={id:'trip-osaka',destination:'Osaka',startDate:'2026-12-13',days:[day,otherDay]};
const life={stage:'traveling',visits:[{id:'morning'}],notes:[{date:'2026-12-13',text:'morning preserved'}]};
const scope={date:'2026-12-13',dayId:'day-osaka',stopId:'river'};
const noon={date:scope.date,minute:12*60};
const indoor={id:'museum-stop',title:'Museum visit',category:'Sightseeing',place:point('museum-place','Museum')};

test('only exact local time spans and same starts can establish a conflict',()=>{
 const items=[stop('a','09:00–10:00'),stop('b','09:40'),stop('c','10:00-11:00'),stop('d','10:00'),stop('e','Morning'),stop('f',''),stop('g','23:30–01:00'),stop('h','25:00')];
 assert.deepEqual(reviewDayTimeConflicts(items),{
  conflicts:[{first:'a',second:'b'},{first:'c',second:'d'}],uncheckable:['e','f','g','h']
 });
});
test('Osaka replacement review is limited to the chosen later stop, with no write and no estimated price',()=>{
 const start=JSON.stringify({plan,life,indoor});
 const d=reviewRemainingStopReplacement(plan,life,scope,noon,indoor);
 assert.deepEqual([d.tripId,d.dayId,d.date],[plan.id,day.id,scope.date]);
 assert.deepEqual(d.before,day.items[1]);
 assert.notEqual(d.before,day.items[1]);
 assert.notEqual(d.before.place,day.items[1].place);
 assert.deepEqual(d.after,{...indoor,time:'14:00–15:00',estimate:null});
 assert.deepEqual(d.conflicts,[]);
 assert.deepEqual(d.uncheckable,['later']);
 assert.equal(JSON.stringify({plan,life,indoor}),start);
});
test('would-be overlap is exposed in the diff and creates no booking or schedule write',()=>{
 const changed={...plan,days:[{...day,items:[...day.items,stop('overlap','14:30–15:30')]},otherDay]};
 const d=reviewRemainingStopReplacement(changed,life,scope,noon,indoor);
 assert.deepEqual(d.conflicts,[{first:indoor.id,second:'overlap'}]);
 assert.equal(changed.days[0].items[1].id,'river');
});
test('recomputing a proposed change detects selected-day edits and stops that are no longer eligible',()=>{
 const d=reviewRemainingStopReplacement(plan,life,scope,noon,indoor);
 const elsewhere={...plan,days:[day,{...otherDay,items:[]}]};
 assert.equal(d.signature,reviewRemainingStopReplacement(elsewhere,life,scope,noon,indoor).signature);
 const changed={...plan,days:[{...day,items:day.items.map(x=>x.id==='tea'?{...x,title:'Tea moved'}:x)},otherDay]};
 assert.notEqual(d.signature,reviewRemainingStopReplacement(changed,life,scope,noon,indoor).signature);
 assert.throws(()=>reviewRemainingStopReplacement(plan,{...life,visits:[...life.visits,{id:'river'}]},scope,noon,indoor),/unvisited/);
 assert.throws(()=>reviewRemainingStopReplacement(plan,life,scope,{date:scope.date,minute:14*60},indoor),/later time/);
 assert.throws(()=>reviewRemainingStopReplacement(plan,life,{...scope,stopId:'later'},noon,indoor),/later time/);
 assert.throws(()=>reviewRemainingStopReplacement(plan,life,{...scope,dayId:otherDay.id},noon,indoor),/destination time/);
 assert.throws(()=>reviewRemainingStopReplacement(plan,{...life,stage:'finished'},scope,noon,indoor),/in progress/);
});
test('a replacement needs a legitimate pin and a distinct trip stop ID',()=>{
 assert.throws(()=>reviewRemainingStopReplacement(plan,life,scope,noon,{...indoor,place:point('bad','Bad',95)}),/verified replacement/);
 assert.throws(()=>reviewRemainingStopReplacement(plan,life,scope,noon,{...indoor,place:day.items[1].place}),/already planned/);
 assert.throws(()=>reviewRemainingStopReplacement(plan,life,scope,noon,{...indoor,id:'other-stop'}),/new stop ID/);
});
