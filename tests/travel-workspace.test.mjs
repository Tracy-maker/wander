import assert from 'node:assert/strict';
import {test} from 'node:test';
import {backupFromWorkspace,mergeTravelWorkspaces,replaceTravelWorkspace,sameWorkspace,workspaceFromBackup} from '../src/utils/travelWorkspace.ts';
const tripKey='wander.pip.itineraries.v1',ledger='wanderwhiz.trip.v1',progress='wander.trip.lifecycle.v1.a';
const day='2026-12-12';
const trip=(id,name)=>({id,name,startDate:day,destination:'Tokyo',currency:'JPY',budget:13000,days:[{id:'f-day',items:[{id:'f-stop',title:'Museum',time:'10:00'}]}]});
const expense=(id,amount)=>({id,name:'Fixture',amount,day,currency:'JPY',category:'Tickets',itineraryId:'a'});
const inputs=(trips,expenses=[])=>workspaceFromBackup({schema:1,entries:{[tripKey]:JSON.stringify(trips),[ledger]:JSON.stringify({currency:'AUD',currencyManual:true,expenses,budgets:{JPY:100}}),[progress]:JSON.stringify({stage:'planning'})}});
test('workspace splits valid owned business records and reconstructs stable IDs and actual currencies',()=>{
 const rows=inputs([trip('a','First')],[expense('ticket',900)]);
 assert.deepEqual(rows.map(r=>r.kind).sort(),['budget','expense','progress','trip']);
 const copy=backupFromWorkspace(rows,{currency:'IDR',currencyManual:true});
 assert.equal(JSON.parse(copy.entries[tripKey])[0].days[0].items[0].id,'f-stop');
 assert.equal(JSON.parse(copy.entries[ledger]).expenses[0].currency,'JPY');
 assert.equal(JSON.parse(copy.entries[ledger]).currency,'IDR');
 assert(sameWorkspace(rows,workspaceFromBackup(copy)));
});
test('first import merges distinct trips without assuming absence means deletion',()=>{
 const a=inputs([trip('a','First')]),b=inputs([trip('b','Second')]);
 const merge=mergeTravelWorkspaces(null,a,b);
 assert.deepEqual(merge.conflicts,[]);
 assert.deepEqual(merge.rows.filter(r=>r.kind==='trip').map(r=>r.key),['a','b']);
});
test('independent changes merge, edits or deletion of the same stable ID conflict',()=>{
 const a=inputs([trip('a','First')],[expense('ticket',900)]);
 const local=inputs([trip('a','From device')],[expense('ticket',900)]);
 const remote=inputs([trip('a','First')],[expense('ticket',1300)]);
 const merged=mergeTravelWorkspaces(a,local,remote);
 assert.equal(merged.conflicts.length,0);
 assert.equal(merged.rows.find(r=>r.kind==='trip').value.name,'From device');
 assert.equal(merged.rows.find(r=>r.kind==='expense').value.amount,1300);
 const conflicted=mergeTravelWorkspaces(a,local,inputs([],[expense('ticket',900)]));
 assert.equal(conflicted.conflicts[0].key,'a');
});
test('workspace reconciles an arrival update and an independent expense change without losing travel details',()=>{
 const baseTrip=trip('a','Tokyo weekend');
 const arrival={date:day,departureDate:'2026-12-11',time:'20:00',planThatDay:false};
 const localTrip={...baseTrip,departureCity:'Osaka, Japan',arrival};
 const base=inputs([baseTrip],[expense('ticket',900)]);
 const local=inputs([localTrip],[expense('ticket',900)]);
 const remote=inputs([baseTrip],[expense('ticket',1300)]);
 const merged=mergeTravelWorkspaces(base,local,remote);
 assert.deepEqual(merged.conflicts,[]);
 const exported=backupFromWorkspace(merged.rows);
 const uploaded=JSON.parse(JSON.stringify(exported));
 const data=new Map();
 const storage={get length(){return data.size;},key:i=>[...data.keys()][i]??null,getItem:k=>data.get(k)??null,removeItem:k=>data.delete(k),setItem:(key,value)=>data.set(key,value)};
 replaceTravelWorkspace(storage,workspaceFromBackup(uploaded));
 const downloaded=JSON.parse(data.get(tripKey))[0];
 assert.equal(downloaded.departureCity,'Osaka, Japan');
 assert.deepEqual(downloaded.arrival,arrival);
 assert.equal(JSON.parse(data.get(ledger)).expenses[0].amount,1300);

 const differentArrival=inputs([{...localTrip,arrival:{...arrival,time:'21:00'}}],[expense('ticket',900)]);
 const conflict=mergeTravelWorkspaces(base,local,differentArrival).conflicts[0];
 assert.equal(conflict.key,'a');
 assert.equal(conflict.kind,'trip');
});
test('device workspace fails safely on inconsistent cloud values and rolls back browser writes',()=>{
 const rows=inputs([trip('a','First')],[expense('ticket',900)]);
 assert.throws(()=>backupFromWorkspace(rows.map(r=>r.kind==='expense'?{...r,value:{...r.value,amount:-1}}:r)),/unsupported record/);
 const data=new Map([[tripKey,JSON.stringify([trip('x','Old')])],['unrelated','keep']]);
 const storage={get length(){return data.size;},key:i=>[...data.keys()][i]??null,getItem:k=>data.get(k)??null,removeItem:k=>data.delete(k),setItem(k,v){if(k===ledger)throw Error('quota');data.set(k,v);}};
 assert.throws(()=>replaceTravelWorkspace(storage,rows),/rolled back/);
 assert.equal(JSON.parse(data.get(tripKey))[0].id,'x');
 assert.equal(data.get('unrelated'),'keep');
});
