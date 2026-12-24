import {test} from 'node:test';
import assert from 'node:assert/strict';
import {appendMissingTripsToBackup,applyBackupTripUpdates,reviewBackupTripUpdates,copyMissingBackupTrips,encodeDeviceBackup,parseDeviceBackup,readDeviceBackup,restoreDeviceBackup,reviewDeviceReplacement} from '../src/utils/deviceBackup.mjs';

function storage(init={},failKey=''){
 const data=new Map(Object.entries(init));let fail=true;
 return {get length(){return data.size;},key:i=>[...data.keys()][i]??null,getItem:key=>data.get(key)??null,
  setItem(key,value){if(key===failKey&&fail){fail=false;throw Error('quota');}data.set(key,value);},removeItem:key=>data.delete(key)};
}
const tripKey='wander.pip.itineraries.v1';
const clockKey='wanderwhiz.clock.preferences.v1';
const greetings='wanderwhiz.pip.greetings';
const lifecycle='wander.trip.lifecycle.v1.fixture';
const expenseKey='wanderwhiz.trip.v1';
test('backup round trips durable app data and never copies browser auth or Pip conversations',()=>{
 const transport='Airport train, local metro, then bus to the hotel. Allow enough transfer time and check the official service information before departure.';
 const plan={id:'fixture',destination:'Tokyo',startDate:'2026-10-15',currency:'JPY',budget:10000,transport,days:[{id:'first',items:[{id:'museum',title:'Museum',time:'14:30'}]}],conversation:[{role:'You',text:'PRIVATE CHAT CANARY'}]};
 const src=storage({
  [tripKey]:JSON.stringify([plan]),[lifecycle]:JSON.stringify({stage:'traveling',visits:[{id:'museum',date:'2026-10-15',title:'Museum'}]}),
  [expenseKey]:JSON.stringify({currency:'AUD',expenses:[{id:'expense',name:'Ticket',day:'2026-10-15',amount:2300,currency:'JPY',category:'Tickets',itineraryId:'fixture'}]}),
  [greetings]:'off','firebase:authUser:skip':'DO NOT COPY','wander.pip.history':'DO NOT COPY','other-app':'DO NOT COPY',
 });
 const backup=readDeviceBackup(src),data=encodeDeviceBackup(backup);
 assert.doesNotMatch(data,/PRIVATE CHAT CANARY|DO NOT COPY|authUser|conversation/);
 const dest=storage({unrelated:'keep',[clockKey]:'{}'});
 restoreDeviceBackup(dest,parseDeviceBackup(data));
 assert.equal(JSON.parse(dest.getItem(tripKey))[0].days[0].items[0].id,'museum');
 assert.ok(transport.length>100);
 assert.equal(JSON.parse(dest.getItem(tripKey))[0].transport,transport);
 assert.equal(JSON.parse(dest.getItem(lifecycle)).visits[0].date,'2026-10-15');
 assert.equal(JSON.parse(dest.getItem(expenseKey)).expenses[0].currency,'JPY');
 assert.equal(JSON.parse(dest.getItem(expenseKey)).expenses[0].itineraryId,'fixture');
 assert.equal(dest.getItem(greetings),null);
 assert.equal(dest.getItem('unrelated'),'keep');
 assert.equal(dest.getItem(clockKey),'{}');
 assert.match(src.getItem(tripKey),/PRIVATE CHAT CANARY/);
});
test('corrupt, oversized and foreign entries fail without touching local keys',()=>{
 const dest=storage({[greetings]:'off'});
 assert.throws(()=>restoreDeviceBackup(dest,{schema:1,entries:{[expenseKey]:'{}','firebase:authUser:skip':'oops'}}));
 assert.throws(()=>parseDeviceBackup(JSON.stringify({schema:2,entries:{}})));
 assert.throws(()=>encodeDeviceBackup({schema:1,entries:{[clockKey]:'🌏'.repeat(200000)}}),/too large/);
 assert.equal(dest.getItem(greetings),'off');
});
test('device quota failure rolls earlier writes back',()=>{
 const dest=storage({[expenseKey]:'{}'},lifecycle);
 assert.throws(()=>restoreDeviceBackup(dest,{schema:1,entries:{[expenseKey]:'{"currency":"JPY"}',[lifecycle]:'{}'}}),/rolled back/);
 assert.equal(dest.getItem(expenseKey),'{}');
 assert.equal(dest.getItem(lifecycle),null);
});

test('copy legacy desktop trips to a second device without overwriting or duplicating',()=>{
 const old={id:'desktop-trip',name:'Desktop Osaka',destination:'Osaka',startDate:'2026-12-12',currency:'JPY',budget:1000,days:[{id:'day-1',items:[{id:'stop-1',title:'Museum',time:'10:00'}]}]};
 const same={...old,id:'existing',name:'Desktop version'};
 const mobileEdit={...same,name:'Keep my phone edit'};
 const desktopTrips=JSON.stringify([old,same]);
 const desktop=storage({[tripKey]:desktopTrips});
 const phone=storage({[tripKey]:JSON.stringify([mobileEdit]),[expenseKey]:'{"currency":"AUD"}'});
 const cloud=encodeDeviceBackup(readDeviceBackup(desktop));
 assert.equal(copyMissingBackupTrips(phone,cloud),1);
 assert.equal(copyMissingBackupTrips(phone,cloud),0);
 const [kept,added]=JSON.parse(phone.getItem(tripKey));
 assert.deepEqual(kept,mobileEdit);
 assert.equal(added.id,old.id);
 assert.equal(added.days[0].items[0].id,'stop-1');
 assert.equal(phone.getItem(expenseKey),'{"currency":"AUD"}');
 assert.equal(desktop.getItem(tripKey),desktopTrips);
 const full=JSON.stringify(Array.from({length:12},(_,i)=>({...mobileEdit,id:'phone-'+i})));
 const fullPhone=storage({[tripKey]:full});
 assert.throws(()=>copyMissingBackupTrips(fullPhone,cloud),/No trips were changed/);
 assert.equal(fullPhone.getItem(tripKey),full);
});

test('full restore review shows local-only trips and compares without writing',()=>{
 const first={id:'old',name:'Keep my Osaka trip',destination:'Osaka',startDate:'2026-12-12',currency:'JPY',budget:1000,days:[{id:'day-1',items:[{id:'stop-1',title:'Museum',time:'10:00'}]}]};
 const changed={...first,id:'same',name:'Before'};
 const incoming={...first,id:'new',name:'New trip'};
 const local=storage({[tripKey]:JSON.stringify([first,changed]),[clockKey]:'{"unchanged":true}'});
 const source=encodeDeviceBackup({schema:1,entries:{[tripKey]:JSON.stringify([incoming,{...changed,name:'After'}])}});
 const preview=reviewDeviceReplacement(local,source);
 assert.deepEqual(preview.rows,[{label:'Trips',added:1,changed:1,notInBackup:1,changes:[
  {action:'Add',label:'New trip',id:'new'},{action:'Replace',label:'Before → After',id:'same'},
  {action:'Remove from this device',label:'Keep my Osaka trip',id:'old'}]}]);
 assert.equal(preview.otherEntries,0);
 const altered=storage({[tripKey]:JSON.stringify([{...first,name:'Edited in another tab'},changed])});
 assert.notEqual(reviewDeviceReplacement(altered,source).snapshot,preview.snapshot);
 assert.deepEqual(JSON.parse(local.getItem(tripKey)),[first,changed]);
 assert.equal(local.getItem(clockKey),'{"unchanged":true}');
 assert.throws(()=>reviewDeviceReplacement(storage({[tripKey]:'['}),source),/saved record could not be read/);
});


test('a syntactically valid old spending record with an unreadable expense cannot be silently omitted in a backup or restore',()=>{
 const raw=JSON.stringify({currency:'AUD',expenses:[{id:'bad-old-record',name:'Unrecognized amount',amount:'unknown',day:'2026-12-15',category:'Food'}]});
 const device=storage({[expenseKey]:raw});
 assert.throws(()=>readDeviceBackup(device),/saved record could not be read/);
 assert.throws(()=>reviewDeviceReplacement(device,encodeDeviceBackup({schema:1,entries:{[expenseKey]:'{}'}})),/saved record could not be read/);
 assert.equal(device.getItem(expenseKey),raw);
});

test('preview then apply only itinerary changes from a backup, preserving private and unrelated device records',()=>{
 const plan={id:'shared',name:'Cloud version',destination:'Osaka',startDate:'2026-12-12',currency:'JPY',budget:1000,days:[{id:'day-1',items:[{id:'stop-1',title:'Museum',time:'10:00'}]}]};
 const other={...plan,id:'local-only',name:'Local-only plan'};
 const localOriginal={...plan,name:'Phone version',conversation:[{role:'You',text:'local private note'}]};
 const local=storage({[tripKey]:JSON.stringify([localOriginal,other]),[expenseKey]:'{"currency":"AUD"}',[lifecycle]:'{"stage":"traveling"}'});
 const incoming=encodeDeviceBackup(readDeviceBackup(storage({[tripKey]:JSON.stringify([plan,{...plan,id:'missing',name:'New plan'}]),[expenseKey]:'{"currency":"JPY"}'})));
 const review=reviewBackupTripUpdates(local,incoming);
 assert.deepEqual(review.changes.map(r=>[r.action,r.id]),[['Add','missing'],['Replace','shared']]);
 assert.equal(JSON.parse(local.getItem(tripKey))[0].name,'Phone version');
 const edited=storage({[tripKey]:JSON.stringify([{...localOriginal,name:'New local edit'},other])});
 assert.throws(()=>applyBackupTripUpdates(edited,incoming,review.snapshot),/A copy changed/);
 assert.equal(JSON.parse(edited.getItem(tripKey))[0].name,'New local edit');
 assert.equal(applyBackupTripUpdates(local,incoming,review.snapshot),2);
 const [updated,kept,added]=JSON.parse(local.getItem(tripKey));
 assert.equal(updated.name,'Cloud version');
 assert.deepEqual(updated.conversation,localOriginal.conversation);
 assert.deepEqual(kept,other);
 assert.equal(added.name,'New plan');
 assert.equal(local.getItem(expenseKey),'{"currency":"AUD"}');
 assert.equal(local.getItem(lifecycle),'{"stage":"traveling"}');
 const again=reviewBackupTripUpdates(local,incoming);
 assert.equal(again.changes.length,0);
 assert.equal(applyBackupTripUpdates(local,incoming,again.snapshot),0);
});

test('review reveals an edited stop even when the local and backup trip have the same name',()=>{
 const cloud={id:'shared',name:'Tokyo trip',destination:'Tokyo',startDate:'2026-12-12',currency:'JPY',budget:0,days:[{id:'day-1',items:[{id:'stop-1',title:'Backup museum',time:'10:00'}]}]};
 const localPlan={...cloud,days:[{id:'day-1',items:[{id:'stop-1',title:'Locally edited gallery',time:'12:30'}]}]};
 const phone=storage({[tripKey]:JSON.stringify([localPlan])});
 const source=encodeDeviceBackup(readDeviceBackup(storage({[tripKey]:JSON.stringify([cloud])})));
 const review=reviewBackupTripUpdates(phone,source);
 assert.equal(review.changes[0].label,'Tokyo trip');
 assert.deepEqual(review.changes[0].difference,{currentCount:1,backupCount:1,before:['Day 1 · 12:30 · Locally edited gallery'],after:['Day 1 · 10:00 · Backup museum']});
 assert.equal(JSON.parse(phone.getItem(tripKey))[0].days[0].items[0].title,'Locally edited gallery');
});

test('account sync appends only new plans, preserving the saved version and other cloud data',()=>{
 const trip=(id,name)=>({id,name,destination:'Osaka',startDate:'2026-12-12',currency:'JPY',budget:1000,
  days:[{id:'day',items:[{id:'museum',title:'Museum',time:'10:00'}]}]});
 const cloudPlan=trip('shared','Keep already saved version');
 const older=trip('cloud-only','Keep previous trip');
 const deviceNew={...trip('new','Phone trip'),conversation:[{role:'You',text:'PRIVATE CHAT CANARY'}]};
 const cloudInput=storage({[tripKey]:JSON.stringify([cloudPlan,older]),[expenseKey]:JSON.stringify({currency:'AUD',expenses:[{id:'receipt',name:'Ticket',day:'2026-12-12',amount:50,currency:'AUD',category:'Tickets'}]}),[lifecycle]:'{}'});
 const prior=readDeviceBackup(cloudInput);
 // A valid legacy record may not be byte-identical after normalization.
 prior.entries[lifecycle]='{ "stage": "traveling" }';
 const source=encodeDeviceBackup(prior);
 const device=storage({[tripKey]:JSON.stringify([trip('shared','Device edit'),deviceNew]),[expenseKey]:'{"currency":"JPY"}'});
 const result=appendMissingTripsToBackup(device,source);
 const now=parseDeviceBackup(result.payload);
 const before=parseDeviceBackup(source);
 assert.equal(result.count,1);
 assert.deepEqual(JSON.parse(now.entries[tripKey]).map(row=>row.name),['Keep already saved version','Keep previous trip','Phone trip']);
 assert.equal(now.entries[expenseKey],before.entries[expenseKey]);
 assert.equal(now.entries[lifecycle],before.entries[lifecycle]);
 assert.equal(JSON.parse(result.payload).entries[lifecycle],prior.entries[lifecycle]);
 assert.equal(JSON.parse(result.payload).entries[expenseKey],prior.entries[expenseKey]);
 assert.doesNotMatch(result.payload,/PRIVATE CHAT CANARY/);
 assert.equal(JSON.parse(device.getItem(tripKey))[0].name,'Device edit');
 assert.deepEqual(appendMissingTripsToBackup(device,result.payload),{count:0,payload:null});
 assert.deepEqual(Object.keys(parseDeviceBackup(appendMissingTripsToBackup(device,null).payload).entries),[tripKey]);
 assert.throws(()=>appendMissingTripsToBackup(device,'invalid'),/Nothing was changed/);
});

test('malicious import over the trip limit or invalid ID cannot replace local data',()=>{
 const plan={id:'fixture',destination:'Tokyo',startDate:'2026-10-15',currency:'JPY',budget:10000,days:[{id:'first',items:[]}]};
 const original=JSON.stringify([plan]);
 const local=storage({[tripKey]:original});
 for(const incoming of [
  Array.from({length:13},(_,i)=>({...plan,id:'forged-'+i})),
  [{...plan,id:'control\nfixture'}],
  [{...plan,id:'x'.repeat(161)}],
 ]){
  const backup={schema:1,entries:{[tripKey]:JSON.stringify(incoming)}};
  assert.throws(()=>restoreDeviceBackup(local,backup),/Nothing was changed/);
  assert.equal(local.getItem(tripKey),original);
 }
});

test('a malformed lifecycle import cannot silently drop visits or notes',()=>{
 const original=JSON.stringify({stage:'traveling',notes:[{date:'2026-12-01',text:'Keep my private note'}]});
 const local=storage({[lifecycle]:original});
 for(const record of [
  {stage:'traveling',notes:'malformed'},
  {stage:'traveling',notes:[{date:'invalid',text:'invalid'}]},
  {stage:'traveling',visits:[{id:'missing-date',title:'Invalid'}]},
  {stage:'finished'},
 ]){
  assert.throws(()=>restoreDeviceBackup(local,{schema:1,entries:{[lifecycle]:JSON.stringify(record)}}),/Nothing was changed/);
  assert.equal(local.getItem(lifecycle),original);
 }
});
