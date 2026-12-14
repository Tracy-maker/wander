import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseReplanOrder,proposedDayItems,dayReplanSnapshot,lockedForReplan} from '../src/utils/pipDayReplan.ts';
const stop=(id,time='')=>({id,title:id,time,category:'Sightseeing',estimate:null,place:{id,name:id,latitude:34.69,longitude:135.49}});
const life={stage:'traveling',visits:[{id:'visited'}]};
test('Pip replan accepts only an exact permutation without extra or invented stops',()=>{
 assert.deepEqual(parseReplanOrder('[3,1,2]',3),[2,0,1]);
 assert.deepEqual(parseReplanOrder('```json\n[2,1]\n```',2),[1,0]);
 for(const result of ['[1,1,3]','[1,2,9]','[1,2]','["1",2,3]','[1,2,3,4]','Story: [1,2,3]'])assert.equal(parseReplanOrder(result,3),null);
});
test('Pip replan cannot replace visited, unconfirmed, timed or fixed event stops',()=>{
 const visited=stop('visited'),timed=stop('timed','14:00'),event={...stop('event'),eventListing:{id:'event'}},unknown={...stop('unknown'),place:undefined};
 const [one,two,fresh]=['one','two','fresh'].map(id=>stop(id));
 for(const row of [visited,timed,event,unknown])assert.equal(lockedForReplan(row,life),true);
 const day={id:'current',day:1,items:[visited,one,timed,two,event,unknown]};
 const items=proposedDayItems(day,life,[{key:'one',activity:one},{key:'fresh',activity:fresh}],[1,0]);
 assert.deepEqual(items,[visited,fresh,timed,one,event,unknown]);
 assert.deepEqual(day.items,[visited,one,timed,two,event,unknown]);
 const trip={id:'id',startDate:'2026-12-20',destination:'Osaka',days:[day]};
 assert.notEqual(dayReplanSnapshot(trip,day,life),dayReplanSnapshot(trip,day,{...life,visits:[...life.visits,{id:'one'}]}));
 assert.notEqual(dayReplanSnapshot(trip,day,life),dayReplanSnapshot({...trip,startDate:'2026-12-21'},day,life));
});
