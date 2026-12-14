import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reorderTripStop} from '../src/utils/itineraryEditor.mjs';

test('reorder within one day preserves stable stop data, other days and an explicit positional not time-based order',()=>{
 const stop=(id:string,time:string)=>({id,title:id,time,category:'Sightseeing',estimate:5,place:{id:'pin-'+id,name:id,latitude:-37,longitude:145}});
 const first=stop('one','08:00'),second=stop('two','Morning'),third=stop('three','Evening');
 const day={id:'day-one',day:1,items:[first,second,third]},tomorrow={id:'day-two',day:2,items:[stop('four','12:00')]};
 const original=[day,tomorrow];
 const moved=reorderTripStop(original,day.id,third.id,first.id,'before');
 assert.deepEqual(moved[0].items,[third,first,second]);
 assert.equal(moved[0].items[0],third);
 assert.equal(moved[1],tomorrow);
 assert.deepEqual(day.items,[first,second,third]);
 assert.equal(reorderTripStop(moved,day.id,third.id,first.id,'before'),moved);
 assert.deepEqual(reorderTripStop(moved,day.id,third.id,second.id,'after')[0].items,[first,second,third]);
 assert.throws(()=>reorderTripStop(moved,day.id,third.id,'missing','after'),/no longer on this day/);
});
