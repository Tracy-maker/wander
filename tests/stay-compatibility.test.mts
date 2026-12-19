import {test} from 'node:test';
import assert from 'node:assert/strict';
import {itineraryKey,updateItinerary} from '../src/utils/pipItinerary.mjs';
import {parseDeviceBackup,readDeviceBackup} from '../src/utils/deviceBackup.mjs';
import {toPortableTrip} from '../src/utils/portableTrip.mjs';
import {backupFromWorkspace,readWorkspaceRows,workspaceFromBackup} from '../src/utils/travelWorkspace.ts';

function fixture(){
 const stay={id:'new',name:'Do not silently drop'};
 const plan={id:'existing',createdAt:'2026-12-01T10:00:00Z',startDate:'2026-12-16',name:'Original',
  destination:'Tokyo',currency:'JPY',budget:2000,accommodation:'Near Tokyo Station',transport:'Rail',
  days:[{items:[]}],stays:[stay]};
 const entries=new Map([[itineraryKey,JSON.stringify([plan])]]);
 const storage={get length(){return entries.size;},key:(i:number)=>[...entries.keys()][i]??null,
  getItem:(k:string)=>entries.get(k)??null,setItem:(k:string,v:string)=>{entries.set(k,v);},removeItem:(k:string)=>{entries.delete(k);}};
 return {plan,stay,storage};
}
test('stable main targeted save, portable trip, backup drop unknown stay rows; cloud restore rejects them',()=>{
 const {plan,storage}=fixture();
 assert.equal(Object.hasOwn(toPortableTrip(plan),'stays'),false);
 const backup=readDeviceBackup(storage);
 assert.equal(Object.hasOwn(JSON.parse(backup.entries[itineraryKey])[0],'stays'),false);
 assert.equal(Object.hasOwn(workspaceFromBackup(backup)[0].value,'stays'),false);
 // The old client rejects a cloud trip that differs from its canonical decoded record.
 assert.throws(()=>backupFromWorkspace([{id:'trip_existing',kind:'trip',key:'existing',value:plan}]),/unsupported record/);
 updateItinerary(storage,'existing',{name:'Edited by old client'});
 const local=JSON.parse(storage.getItem(itineraryKey)!)[0];
 assert.equal(Object.hasOwn(local,'stays'),false);
 assert.equal(local.name,'Edited by old client');
 assert.equal(local.accommodation,'Near Tokyo Station');
});
test('stable main does not sanction a new lodging sidecar or workspace record type',()=>{
 const {stay,storage}=fixture(),sidecar='wander.trip.stays.v2.existing';
 storage.setItem(sidecar,JSON.stringify([stay]));
 assert.equal(Object.hasOwn(readDeviceBackup(storage).entries,sidecar),false);
 assert.throws(()=>parseDeviceBackup(JSON.stringify({schema:1,entries:{[sidecar]:'[]'}})),/saved record could not be read/);
 assert.throws(()=>parseDeviceBackup(JSON.stringify({schema:2,entries:{}})),/saved record could not be read/);
 assert.throws(()=>readWorkspaceRows([{id:'stay_new',kind:'stay',key:'new',value:stay}]),/unsupported record/);
});
