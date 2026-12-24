import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assertScheduledEventChanges,inspectSavedItineraries,itineraryKey,scheduledEvent,updateItinerary,validateEditableItinerary,type EditableItinerary} from '../src/utils/pipItinerary.ts';
import {parseStoredTrip,STORAGE} from '../src/utils/tripPlan.ts';
import {lifecycleKey,unlinkedNotesId} from '../src/utils/tripLifecycle.ts';
import {parseDeviceBackup} from '../src/utils/deviceBackup.ts';
import {backupFromWorkspace,mergeTravelWorkspaces,workspaceFromBackup} from '../src/utils/travelWorkspace.ts';
import {encodeTripStays,tripStaysStorageKey} from '../src/utils/stayStorage.ts';

const date='2027-03-20';
const basePlan={id:'a',source:'manual' as const,destination:'Tokyo, Japan',accommodation:'',transport:'',name:'Synthetic trip',startDate:date,currency:'JPY',budget:300,days:[{id:'day',day:1,items:[]}]};
const expense={id:'receipt',name:'Fixture',currency:'JPY',amount:300,category:'Food',day:'2026-12-20',itineraryId:'a'};
const planKey=lifecycleKey('a');
const unlinkedKey=lifecycleKey(unlinkedNotesId);
const notes=(text:string)=>JSON.stringify({stage:'traveling',notes:[{date,text}]});
const unlinkedNotes=JSON.stringify({stage:'planning',notes:[{date,text:'Independent spending date note'}]});
const progressId='progress_'+encodeURIComponent(planKey);
const otherProgressId='progress_'+encodeURIComponent(unlinkedKey);
const stayKey=tripStaysStorageKey('a')!;
const stayData=encodeTripStays('a',[{id:'stay',name:'Fixture hotel',checkIn:date,checkOut:'2027-03-21',point:null,estimate:null}],{});
function workspace(trips:unknown[],progress?:string,stay?:string){
 return workspaceFromBackup({schema:1,entries:{[itineraryKey]:JSON.stringify(trips),[STORAGE]:JSON.stringify({currency:'JPY',expenses:[expense]}),
  [unlinkedKey]:unlinkedNotes,...(progress?{[planKey]:progress}:{}),...(stay?{[stayKey]:stay}:{})}});
}

test('deletion vs newly recorded remote memory groups trip and progress instead of creating an orphan',()=>{
 const base=workspace([basePlan]),removed=workspace([]),remote=workspace([basePlan],notes('New remote memory'));
 const merged=mergeTravelWorkspaces(base,removed,remote);
 assert.deepEqual(merged.conflicts,[{id:'trip_a',kind:'trip',key:'a',related:[progressId]}]);
 assert.equal(merged.rows.some(row=>row.id===progressId),false);
 assert.equal(merged.rows.some(row=>row.id===otherProgressId),true);
 assert.equal(merged.rows.some(row=>row.kind==='expense'),true);
 // The explicit whole-group choice retains the complete trip or none of its progress.
 const kept=[...merged.rows,...remote.filter(row=>row.id==='trip_a'||row.id===progressId)];
 const retained=backupFromWorkspace(kept);
 assert.equal(JSON.parse(retained.entries[planKey]).notes[0].text,'New remote memory');
 assert.equal(JSON.parse(retained.entries[itineraryKey])[0].id,'a');
 const deleted=backupFromWorkspace(merged.rows);
 assert.equal(deleted.entries[planKey],undefined);
 assert.equal(JSON.parse(deleted.entries[itineraryKey]).length,0);
 assert.equal(JSON.parse(deleted.entries[STORAGE]).expenses[0].id,'receipt');
});

test('trip deletion vs edited progress groups all retained stay and progress dependencies in either direction',()=>{
 const base=workspace([basePlan],notes('Original'),stayData);
 const deleted=workspace([]);
 const updated=workspace([basePlan],notes('Revised'),stayData);
 for(const [local,remote] of [[deleted,updated],[updated,deleted]]){
  const merged=mergeTravelWorkspaces(base,local,remote);
  assert.deepEqual(merged.conflicts,[{id:'trip_a',kind:'trip',key:'a',related:['stay_a',progressId]}]);
  assert.equal(merged.rows.some(row=>['trip_a','stay_a',progressId].includes(row.id)),false);
  assert.equal(merged.rows.some(row=>row.kind==='expense'),true);
 }
 const noEdit=mergeTravelWorkspaces(base,deleted,base);
 assert.deepEqual(noEdit.conflicts,[]);
 assert.equal(noEdit.rows.some(row=>['trip_a','stay_a',progressId].includes(row.id)),false);
});

test('explicit invalid legacy itinerary date must not become today on an unrelated edit or backup import',()=>{
 const bad={...basePlan,startDate:'2027-02-29'};
 const good={...basePlan,id:'b',startDate:'2028-02-29'};
 const original=JSON.stringify([bad,good]),rows=new Map([[itineraryKey,original]]);
 const storage={getItem:(k:string)=>rows.get(k)??null,setItem:(k:string,v:string)=>{rows.set(k,v);}};
 const checked=inspectSavedItineraries(storage);
 assert.equal(checked.unreadable,true);
 assert.deepEqual(checked.plans.map(row=>row.id),['b']);
 assert.throws(()=>updateItinerary(storage,'a',{name:'Unrelated rename'}));
 assert.equal(rows.get(itineraryKey),original);
 assert.throws(()=>parseDeviceBackup(JSON.stringify({schema:1,entries:{[itineraryKey]:original}})));
 assert.equal(updateItinerary(storage,'b',{name:'Valid rename'}).startDate,'2028-02-29');
 assert.equal(JSON.parse(rows.get(itineraryKey)!)[0].startDate,bad.startDate);
 const {startDate:_missing,...legacy}=basePlan;
 assert.match(validateEditableItinerary(legacy).startDate,/^\d{4}-\d{2}-\d{2}$/);
});

test('explicit unsupported expense or ledger currency is never relabeled during read or backup',()=>{
 for(const invalid of [{currency:'AUD',expenses:[{...expense,currency:'SLL'}]},{currency:'SLL',expenses:[expense]}]){
  const raw=JSON.stringify(invalid);
  assert.throws(()=>parseStoredTrip(raw),/currency/i);
  assert.throws(()=>parseDeviceBackup(JSON.stringify({schema:1,entries:{[STORAGE]:raw}})));
 }
 const {currency:_missing,...legacyExpense}=expense;
 const good=parseStoredTrip(JSON.stringify({currency:'AUD',expenses:[legacyExpense, {...expense,id:'jpy'}]})).trip;
 assert.deepEqual(good.expenses.map(row=>[row.currency,row.amount]),[['AUD',300],['JPY',300]]);
});

test('expense IDs that collide after trimming or truncation are rejected before rewriting',()=>{
 for(const ids of [[' a','a '],['x'.repeat(200)+'a','x'.repeat(200)+'b']]){
  const raw=JSON.stringify({currency:'JPY',expenses:ids.map(id=>({...expense,id}))});
  assert.throws(()=>parseStoredTrip(raw),/could not be read/i);
  assert.throws(()=>parseDeviceBackup(JSON.stringify({schema:1,entries:{[STORAGE]:raw}})));
 }
 const raw=JSON.stringify({currency:'JPY',expenses:[{...expense,id:' legacy '},expense]});
 const normalized=parseStoredTrip(raw).trip;
 assert.equal(normalized.expenses[0].id,'legacy');
 assert.deepEqual(parseStoredTrip(JSON.stringify(normalized)).trip,normalized);
});

test('known event hours use parsed clock minutes, accept exact closing end and protect previous unaltered history',()=>{
 const schedule={kind:'exhibition',from:date,to:'2027-03-22',zone:'Australia/Melbourne',checkedOn:'2027-03-19',sourceUrl:'https://example.org/fixture',
  hours:[{days:[0,1,2,3,4,5,6],opens:'08:00',closes:'17:00'}],exceptions:{}};
 const listing=scheduledEvent({id:'event:fixture',start:schedule.from,end:schedule.to,verifiedSchedule:schedule});
 assert.ok(listing);
 const withTime=(time:string,include=true)=>({...basePlan,days:[{id:'day',day:1,items:include?[{id:'e',title:'Fixture',time,category:'Exhibition',estimate:null,eventListing:listing}]:[]}]} as EditableItinerary);
 const empty=withTime('',false);
 for(const time of ['','9:30','09:30','16:00–17:00','08:00','08:00 to 09:30'])assert.doesNotThrow(()=>assertScheduledEventChanges(empty,withTime(time)),time);
 for(const time of ['07:59','17:00','16:00–19:00','11:xx','16:00–10:00','11:00–11:00'])assert.throws(()=>assertScheduledEventChanges(empty,withTime(time)),time);
 const legacy=withTime('16:00–19:00');
 assert.doesNotThrow(()=>assertScheduledEventChanges(legacy,{...legacy,name:'Unrelated rename'}));
});
