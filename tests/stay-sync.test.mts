import {test} from 'node:test';
import assert from 'node:assert/strict';
import {adoptGuestTripStays,decodeTripStays,readTripStays,removeTripStays,saveTripStayChoice,saveTripStays,tripStaysStorageKey} from '../src/utils/stayStorage.ts';
import {appendMissingTripsToBackup,applyBackupTripUpdates,copyMissingBackupTrips,encodeDeviceBackup,parseDeviceBackup,readDeviceBackup,restoreDeviceBackup,reviewBackupTripUpdates,reviewDeviceReplacement} from '../src/utils/deviceBackup.ts';
import {backupFromWorkspace,mergeTravelWorkspaces,replaceTravelWorkspace,workspaceFromBackup} from '../src/utils/travelWorkspace.ts';
const tripKey='wander.pip.itineraries.v1',ledger='wanderwhiz.trip.v1';
const trip={id:'trip1',name:'Fixture',destination:'Osaka',startDate:'2030-01-01',currency:'JPY',budget:1000,accommodation:'Old free text',days:[{id:'d1',items:[]}]};
const stay={id:'s1',name:'Hotel A',checkIn:'2030-01-01',checkOut:'2030-01-03',point:{name:'Hotel A',latitude:34.69,longitude:135.5,confirmation:'user-confirmed' as const},estimate:null,notes:'private fixture'};
const storage=(setup:Record<string,string>={})=>{const map=new Map(Object.entries(setup));return {
 get length(){return map.size;},key:(i:number)=>[...map.keys()][i]??null,getItem:(k:string)=>map.get(k)??null,
 setItem:(k:string,v:string)=>{map.set(k,v);},removeItem:(k:string)=>{map.delete(k);},
};};
const owner='fixture-account';
const key=tripStaysStorageKey(trip.id)!;
const device=()=>storage({[tripKey]:JSON.stringify([trip]),[ledger]:JSON.stringify({expenses:[{id:'payment',amount:100,category:'Accommodation',currency:'JPY',day:'2030-01-01',name:'Paid'}]})});
function saved(s:ReturnType<typeof storage>,uid:string|null=owner){
 const r=saveTripStays(s,trip.id,[stay],{ownerId:uid,expectedRevision:null});assert.ok(r.ok);return r;
}
test('v1 guest data remains in its scope; explicit adoption never overwrites an owner or other account',()=>{
 const d=device();
 const legacy=JSON.stringify({schema:1,kind:'wanderwhiz-accommodation',tripId:trip.id,stays:[stay]});
 d.setItem(key,legacy);
 assert.deepEqual(readTripStays(d,trip.id,owner),{ok:true,stays:[],dayChoices:{},revision:null});
 const read=readTripStays(d,trip.id);assert.ok(read.ok);assert.equal(read.revision,legacy);
 const adopted=adoptGuestTripStays(d,trip.id,owner);assert.ok(adopted.ok);
 assert.equal(d.getItem(key),legacy);
 assert.deepEqual(adoptGuestTripStays(d,trip.id,owner),{ok:false,reason:'conflict'});
 assert.deepEqual(readTripStays(d,trip.id,'other'),{ok:true,stays:[],dayChoices:{},revision:null});
 removeTripStays(d,trip.id,owner);
 assert.equal(d.getItem(tripStaysStorageKey(trip.id,owner)!),null);
 assert.equal(d.getItem(key),legacy);
 assert.match(d.getItem(ledger)!,/payment/);
});
test('daily custom route choices persist, survive ordinary stay edits, and reject stale revisions',()=>{
 const d=device(),first=saved(d);
 const pick=saveTripStayChoice(d,trip.id,'2030-01-02','start',null,{ownerId:owner,expectedRevision:first.revision});assert.ok(pick.ok);
 assert.deepEqual(saveTripStayChoice(d,trip.id,'2030-01-02','return','s1',{ownerId:owner,expectedRevision:first.revision}),{ok:false,reason:'conflict'});
 const second=saveTripStayChoice(d,trip.id,'2030-01-02','return','s1',{ownerId:owner,expectedRevision:pick.revision});assert.ok(second.ok);
 assert.deepEqual(second.dayChoices,{'2030-01-02':{start:null,return:'s1'}});
 const edited=saveTripStays(d,trip.id,[{...stay,name:'Adjusted'}],{ownerId:owner,expectedRevision:second.revision});assert.ok(edited.ok);
 assert.deepEqual(edited.dayChoices,second.dayChoices);
 assert.deepEqual(readTripStays(d,trip.id,owner),edited);
 const auto=saveTripStayChoice(d,trip.id,'2030-01-02','start',undefined,{ownerId:owner,expectedRevision:edited.revision});assert.ok(auto.ok);assert.deepEqual(auto.dayChoices,{'2030-01-02':{return:'s1'}});
});
test('unified backup scopes owner records, never exports UID or unrelated guest/other account stay, restores choices and legacy text',()=>{
 const d=device(),first=saved(d),other={...stay,name:'other-account-secret'};
 assert.ok(saveTripStays(d,trip.id,[other],{ownerId:'other'}).ok);
 assert.ok(saveTripStays(d,trip.id,[{...stay,name:'guest-private'}]).ok);
 assert.ok(saveTripStayChoice(d,trip.id,'2030-01-02','return',null,{ownerId:owner,expectedRevision:first.revision}).ok);
 const payload=encodeDeviceBackup(readDeviceBackup(d,owner));
 assert.doesNotMatch(payload,/fixture-account|other-account-secret|guest-private/);
 const incoming=parseDeviceBackup(payload),second=storage();
 restoreDeviceBackup(second,incoming,owner);
 assert.equal(JSON.parse(second.getItem(tripKey)!)[0].accommodation,'Old free text');
 const lodging=readTripStays(second,trip.id,owner);assert.ok(lodging.ok);
 assert.deepEqual(lodging.dayChoices,{'2030-01-02':{return:null}});
 assert.equal(lodging.stays[0].name,'Hotel A');
 assert.equal(second.getItem(key),null);
 assert.throws(()=>parseDeviceBackup(JSON.stringify({schema:1,entries:{[tripKey]:JSON.stringify([trip]),[tripStaysStorageKey(trip.id,owner)!]:incoming.entries[key]}})),/saved record/);
 assert.throws(()=>parseDeviceBackup(JSON.stringify({schema:1,entries:{[key]:incoming.entries[key]}})),/saved record/);
});
test('old backup preserves lodging for retained trip; reviewed deletion removes only active owner stay and leaves other account and actual ledger',()=>{
 const d=device();saved(d);saved(d,'other');
 const older={schema:1 as const,entries:{[tripKey]:JSON.stringify([{...trip,name:'old plan version'}])}};
 restoreDeviceBackup(d,older,owner);
 assert.ok(d.getItem(tripStaysStorageKey(trip.id,owner)!));
 const cleared={schema:1 as const,entries:{[tripKey]:'[]'}};
 const review=reviewDeviceReplacement(d,encodeDeviceBackup(cleared),owner);
 assert.ok(review.requiresBackup);assert.ok(review.otherChanges.includes('Accommodation for a removed trip would be removed'));
 restoreDeviceBackup(d,cleared,owner);
 assert.equal(d.getItem(tripStaysStorageKey(trip.id,owner)!),null);
 assert.ok(d.getItem(tripStaysStorageKey(trip.id,'other')!));assert.match(d.getItem(ledger)!,/payment/);
});
test('copy missing and review stay-only updates preserve existing data and detect stale edit from another tab',()=>{
 const d=device();saved(d);
 const initial=appendMissingTripsToBackup(d,null,owner).payload!;
 const second=storage();
 assert.equal(copyMissingBackupTrips(second,initial,owner),1);
 assert.equal(copyMissingBackupTrips(second,initial,owner),0);
 const changed={...stay,name:'Updated hotel'};
 assert.ok(saveTripStays(d,trip.id,[changed],{ownerId:owner}).ok);
 const payload=encodeDeviceBackup(readDeviceBackup(d,owner));
 const review=reviewBackupTripUpdates(second,payload,owner);
 assert.equal(review.changed,1);
 assert.ok(saveTripStayChoice(second,trip.id,'2030-01-02','start',null,{ownerId:owner}).ok);
 assert.throws(()=>applyBackupTripUpdates(second,payload,review.snapshot,owner),/A copy changed/);
 const fresh=reviewBackupTripUpdates(second,payload,owner);
 assert.equal(applyBackupTripUpdates(second,payload,fresh.snapshot,owner),1);
 const after=readTripStays(second,trip.id,owner);assert.ok(after.ok);assert.equal(after.stays[0].name,'Updated hotel');
});
test('workspace separates stay rows and merges independent edits; same stay simultaneous edits require review',()=>{
 const base=device();saved(base);
 const rows=workspaceFromBackup(readDeviceBackup(base,owner));
 assert.ok(rows.find(r=>r.kind==='stay'));assert.equal(Object.hasOwn(rows.find(r=>r.kind==='trip')!.value,'stays'),false);
 const local=device();restoreDeviceBackup(local,backupFromWorkspace(rows),owner);
 const remote=device();restoreDeviceBackup(remote,backupFromWorkspace(rows),owner);
 saveTripStays(local,trip.id,[{...stay,name:'Local hotel edit'}],{ownerId:owner});
 remote.setItem(tripKey,JSON.stringify([{...trip,name:'Remote trip edit'}]));
 let plan=mergeTravelWorkspaces(rows,workspaceFromBackup(readDeviceBackup(local,owner)),workspaceFromBackup(readDeviceBackup(remote,owner)));
 assert.deepEqual(plan.conflicts,[]);
 const target=device();saved(target,'other');
 replaceTravelWorkspace(target,plan.rows,owner,true);
 const result=readTripStays(target,trip.id,owner);assert.ok(result.ok);assert.equal(result.stays[0].name,'Local hotel edit');
 assert.equal(JSON.parse(target.getItem(tripKey)!)[0].name,'Remote trip edit');
 assert.ok(target.getItem(tripStaysStorageKey(trip.id,'other')!));
 saveTripStays(remote,trip.id,[{...stay,name:'Remote conflicting hotel'}],{ownerId:owner});
 plan=mergeTravelWorkspaces(rows,workspaceFromBackup(readDeviceBackup(local,owner)),workspaceFromBackup(readDeviceBackup(remote,owner)));
 assert.equal(plan.conflicts[0].kind,'stay');
 const old=workspaceFromBackup(readDeviceBackup(base,owner,false));
 replaceTravelWorkspace(target,old,owner,false);
 assert.ok(target.getItem(tripStaysStorageKey(trip.id,owner)!)); // disabled cloud extension can't wipe selected owner
});
