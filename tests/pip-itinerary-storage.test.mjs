import {test} from 'node:test';
import assert from 'node:assert/strict';
import {itineraryKey,readItineraries,saveItinerary,updateItinerary,deleteItinerary,buildStarterItinerary,MAX_TRIP_DAYS,MAX_TRANSPORT_NOTE_LENGTH,validateItinerary,validateEditableItinerary} from '../src/utils/pipItinerary.mjs';
const plan={id:'valid',destination:'Tokyo',currency:'JPY',budget:65000,startDate:'2026-12-15',days:[{items:[{title:'Lunch',time:'12:00',estimate:1000}]}],conversation:[null,{role:'You',text:'Tokyo'}]};
function memory(rows){let value=JSON.stringify(rows);return {getItem(k){if(k.startsWith('wander.trip.lifecycle.v1.'))return null;assert.equal(k,itineraryKey);return value;},setItem(k,v){assert.equal(k,itineraryKey);value=v;}};}
test('invalid saved entries cannot hide healthy plans or occupy save slots',()=>{
 const storage=memory([null,{id:'broken',days:[null]},plan,plan,{...plan,id:'preview'},{...plan,id:'bad-activity',days:[{items:[null]}]}]);
 const [item]=readItineraries(storage);
 assert.equal(readItineraries(storage).length,1);
 assert.equal(item.id,'valid');assert.deepEqual(item.conversation,[{role:'You',text:'Tokyo'}]);
 assert.equal(JSON.parse(storage.getItem(itineraryKey)).length,6,'reading must not rewrite the saved records');
 const created=saveItinerary(storage,{...plan,destination:'Osaka'});
 assert.equal(readItineraries(storage).length,2);
 const before=storage.getItem(itineraryKey);
 assert.throws(()=>updateItinerary(storage,'valid',{name:'Tokyo week'}),/unreadable copy/);
 assert.equal(storage.getItem(itineraryKey),before,'ambiguous legacy records must remain intact');
 assert.equal(updateItinerary(storage,created.id,{name:'Osaka week'}).name,'Osaka week');
 deleteItinerary(storage,created.id);
 assert.deepEqual(readItineraries(storage).map(p=>p.id),['valid']);
});
test('local storage disabled or malformed is a recoverable read',()=>{
 assert.deepEqual(readItineraries({getItem(){throw Error('Storage denied');}}),[]);
 assert.deepEqual(readItineraries({getItem:()=>'{'}),[]);
});

test('a starter plan creates real open days and saves alongside an existing Pip plan',()=>{
 const data={destination:' Tokyo ',startDate:'2027-04-10',days:11,currency:'JPY',budget:25000};
 const draft=buildStarterItinerary(data);
 assert.equal(draft.destination,'Tokyo');assert.equal(draft.source,'manual');
 assert.equal(draft.days.length,11);assert.deepEqual(draft.conversation,[]);
 assert.ok(draft.days.every(day=>day.items.length===0));
 assert.notEqual(draft.days[0].items,draft.days[1].items);
 for(const patch of [{days:0},{days:MAX_TRIP_DAYS+1},{startDate:'2027-02-30'},{startDate:'9999-12-31'},{budget:-1},{destination:' '}])assert.throws(()=>buildStarterItinerary({...data,...patch}));
 assert.equal(buildStarterItinerary({...data,budget:0}).budget,0);
 assert.equal(buildStarterItinerary({...data,days:152}).days.length,152);
 const storage=memory([plan]);
 saveItinerary(storage,draft);
 assert.deepEqual(readItineraries(storage).map(p=>p.source),['manual',undefined]);
 assert.equal(readItineraries(storage)[1].id,'valid');
});

test('only a confirmed map pin survives local editing; drafting does not trust model map coordinates',()=>{
 const place={id:'park',name:'A saved park',latitude:35.7,longitude:139.7,privateNote:'discard'};
 const draft={...plan,days:[{items:[{title:'A park',time:'09:00',estimate:null,place}]}]};
 const storage=memory([]);
 const saved=saveItinerary(storage,draft);
 assert.equal(saved.days[0].items[0].place,undefined);
 const updated=updateItinerary(storage,saved.id,{days:draft.days});
 const verified={id:'park',name:'A saved park',latitude:35.7,longitude:139.7};
 assert.deepEqual(updated.days[0].items[0].place,verified);
 assert.deepEqual(readItineraries(storage)[0].days[0].items[0].place,verified);
 updateItinerary(storage,saved.id,{days:[{items:[{...draft.days[0].items[0],place:{...place,latitude:999}}]}]});
 assert.equal(readItineraries(storage)[0].days[0].items[0].place,undefined);
});

test('transport notes have a shared bound and manual edits survive reload without silent loss',()=>{
 const long='Flight to Tokyo, then metro to the hotel; use a local bus for the museum route and leave time for transfers. Compare official timetables before leaving.';
 assert.ok(long.length>100);
 const storage=memory([]);
 const saved=saveItinerary(storage,{...plan,transport:long});
 assert.equal(saved.transport,long);
 const edited=long+' Use a taxi only if necessary.';
 assert.equal(updateItinerary(storage,saved.id,{transport:edited}).transport,edited);
 assert.equal(readItineraries(storage)[0].transport,edited);
 const exact='x'.repeat(MAX_TRANSPORT_NOTE_LENGTH);
 assert.equal(validateItinerary({...plan,transport:exact}).transport,exact);
 const oversized='x'.repeat(MAX_TRANSPORT_NOTE_LENGTH-9)+' good unfinishedword';
 const checked=validateEditableItinerary({...plan,transport:oversized}).transport;
 assert.ok(checked.length<=MAX_TRANSPORT_NOTE_LENGTH);
 assert.match(checked,/…$/u);
 assert.doesNotMatch(checked,/unfin/);
 assert.equal(validateEditableItinerary({...plan,transport:checked}).transport,checked);
 const withEmoji='x'.repeat(MAX_TRANSPORT_NOTE_LENGTH-2)+'🙂 extra';
 const safe=validateItinerary({...plan,transport:withEmoji}).transport;
 assert.ok(safe.length<=MAX_TRANSPORT_NOTE_LENGTH);
 assert.doesNotMatch(safe,/[\uD800-\uDBFF](?=…$)/u);
 assert.equal(validateEditableItinerary({...plan,transport:{privateNote:'not a string'}}).transport,'');
});
