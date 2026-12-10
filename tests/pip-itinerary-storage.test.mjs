import {test} from 'node:test';
import assert from 'node:assert/strict';
import {itineraryKey,readItineraries,saveItinerary,updateItinerary,deleteItinerary} from '../src/utils/pipItinerary.mjs';
const plan={id:'valid',destination:'Tokyo',currency:'JPY',budget:65000,startDate:'2026-12-15',days:[{items:[{title:'Lunch',time:'12:00',estimate:1000}]}],conversation:[null,{role:'You',text:'Tokyo'}]};
function memory(rows){let value=JSON.stringify(rows);return {getItem(k){assert.equal(k,itineraryKey);return value;},setItem(k,v){assert.equal(k,itineraryKey);value=v;}};}
test('invalid saved entries cannot hide healthy plans or occupy save slots',()=>{
 const storage=memory([null,{id:'broken',days:[null]},plan,plan,{...plan,id:'preview'},{...plan,id:'bad-activity',days:[{items:[null]}]}]);
 const [item]=readItineraries(storage);
 assert.equal(readItineraries(storage).length,1);
 assert.equal(item.id,'valid');assert.deepEqual(item.conversation,[{role:'You',text:'Tokyo'}]);
 assert.equal(JSON.parse(storage.getItem(itineraryKey)).length,6,'reading must not rewrite the saved records');
 const created=saveItinerary(storage,{...plan,destination:'Osaka'});
 assert.equal(readItineraries(storage).length,2);
 assert.equal(updateItinerary(storage,'valid',{name:'Tokyo week'}).name,'Tokyo week');
 deleteItinerary(storage,created.id);
 assert.deepEqual(readItineraries(storage).map(p=>p.id),['valid']);
});
test('local storage disabled or malformed is a recoverable read',()=>{
 assert.deepEqual(readItineraries({getItem(){throw Error('Storage denied');}}),[]);
 assert.deepEqual(readItineraries({getItem:()=>'{'}),[]);
});
