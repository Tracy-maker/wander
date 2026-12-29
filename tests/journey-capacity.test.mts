import test from 'node:test';
import assert from 'node:assert/strict';
import {activeJourneyCount,journeyDatesPassed,journeyStatus,assertJourneyCanBecomeActive} from '../src/utils/journeyCapacity.ts';
import {buildStarterItinerary,saveItinerary,updateItinerary,itineraryKey,type SavedItinerary} from '../src/utils/pipItinerary.ts';

const now=new Date('2027-01-19T16:00:00Z');
function store(){
 const data=new Map<string,string>();
 return {getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value);}};
}
function plan(id:string,startDate:string,days=1,destination='Perth, Australia'):SavedItinerary{
 return {...buildStarterItinerary({destination,startDate,days,currency:'AUD',budget:0}),id};
}
test('the final travel day remains active until midnight in the destination',()=>{
 const s=store(),past=plan('past','2027-01-18',2),today=plan('today','2027-01-20'),future=plan('future','2027-01-27');
 assert.equal(journeyDatesPassed(past,s,new Date(now.getTime()-1)),false);
 assert.equal(journeyDatesPassed(past,s,now),true);
 assert.equal(journeyStatus(past,'traveling',s,now),'past');
 assert.equal(journeyStatus(today,'planning',s,now),'active');
 assert.equal(journeyStatus(future,'finished',s,now),'archived');
 assert.equal(activeJourneyCount([past,today,future],s,now),2);
});
test('an unknown legacy timezone waits until even UTC-12 has passed the last travel day',()=>{
 const legacy=plan('legacy','2027-01-19',1,'Uncatalogued mountain town');
 assert.equal(journeyDatesPassed(legacy,store(),new Date('2027-01-20T11:59:59Z')),false);
 assert.equal(journeyDatesPassed(legacy,store(),new Date('2027-01-20T12:00:00Z')),true);
});
test('a past trip cannot be redated into a fourth active slot; editing an existing active trip is allowed',()=>{
 const s=store(),past=plan('past','2027-01-18'),future=[plan('a','2027-01-21'),plan('b','2027-01-22'),plan('c','2027-01-23')];
 const plans=[past,...future],next={...past,startDate:'2027-01-30'};
 assert.throws(()=>assertJourneyCanBecomeActive(past,next,plans,s,now),/3 active trips/);
 assert.doesNotThrow(()=>assertJourneyCanBecomeActive(future[0],{...future[0],startDate:'2027-02-01'},plans,s,now));
 assert.doesNotThrow(()=>assertJourneyCanBecomeActive(past,next,plans.slice(0,3),s,now));
});
test('creation and date edits enforce capacity without replacing stored history',()=>{
 const s=store(),past=plan('past','2020-01-01'),future=[plan('a','2098-01-21'),plan('b','2098-01-22'),plan('c','2098-01-23')];
 s.setItem(itineraryKey,JSON.stringify([past,...future]));
 const before=s.getItem(itineraryKey);
 assert.throws(()=>saveItinerary(s,plan('new','2098-02-01')),/3 active trips/);
 assert.throws(()=>updateItinerary(s,past.id,{startDate:'2098-02-01'}),/3 active trips/);
 assert.equal(s.getItem(itineraryKey),before);
});

import {appendMissingTripsToBackup,applyBackupTripUpdates,copyMissingBackupTrips,encodeDeviceBackup,readDeviceBackup,restoreDeviceBackup,reviewBackupTripUpdates,reviewDeviceReplacement} from '../src/utils/deviceBackup.ts';
import {assertWorkspaceJourneyCapacity,backupFromWorkspace,replaceTravelWorkspace,workspaceFromBackup} from '../src/utils/travelWorkspace.ts';
import {lifecycleKey} from '../src/utils/tripLifecycle.ts';

function device(entries:Record<string,string>={}){
 const data=new Map(Object.entries(entries));
 return {get length(){return data.size;},key:(i:number)=>[...data.keys()][i]??null,getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value);},removeItem:(key:string)=>{data.delete(key);}};
}
const futureTrips=()=>[plan('a','2098-01-21'),plan('b','2098-01-22'),plan('c','2098-01-23')];
const copyOf=(plans:SavedItinerary[])=>device({[itineraryKey]:JSON.stringify(plans)});
const backupOf=(plans:SavedItinerary[])=>readDeviceBackup(copyOf(plans));

test('bulk backup copy and account append reject a fourth active trip, preserve all existing bytes and allow past rows',()=>{
 const active=futureTrips(),phone=copyOf(active),before=phone.getItem(itineraryKey);
 const newPlan=plan('d','2098-01-24'),past=plan('history','2020-01-01');
 const incoming=encodeDeviceBackup(backupOf([newPlan]));
 assert.throws(()=>copyMissingBackupTrips(phone,incoming),/3 active trips/);
 assert.equal(phone.getItem(itineraryKey),before);
 assert.throws(()=>appendMissingTripsToBackup(copyOf([newPlan]),encodeDeviceBackup(backupOf(active))),/3 active trips/);
 assert.equal(copyMissingBackupTrips(phone,encodeDeviceBackup(backupOf([past]))),1);
 assert.equal(JSON.parse(phone.getItem(itineraryKey)!).length,4);
});

test('reviewed bulk update and full restore cannot reactivate a fourth active trip',()=>{
 const active=futureTrips(),past=plan('history','2020-01-01'),phone=copyOf([...active,past]);
 const before=phone.getItem(itineraryKey);
 const reactivated={...past,startDate:'2098-01-24'};
 const source=encodeDeviceBackup(backupOf([reactivated]));
 const review=reviewBackupTripUpdates(phone,source);
 assert.equal(review.fits,false);assert.match(review.capacityError,/3 active trips/);
 assert.throws(()=>applyBackupTripUpdates(phone,source,review.snapshot),/3 active trips/);
 const full=backupOf([...active,reactivated]);
 assert.match(reviewDeviceReplacement(phone,encodeDeviceBackup(full)).capacityError,/3 active trips/);
 assert.throws(()=>restoreDeviceBackup(phone,full),/3 active trips/);
 assert.equal(phone.getItem(itineraryKey),before);
});

test('full workspace includes archived progress; over-limit new union is blocked while existing excess stays accessible',()=>{
 const active=futureTrips(),extra=plan('d','2098-01-24');
 const finished={stage:'finished',finishedOn:'2020-01-01',report:{from:'2098-01-24',to:'2098-01-24',days:1,planned:0,unconfirmed:0},visits:[],notes:[],reviewedDates:[]};
 const archived=copyOf([...active,extra]);archived.setItem(lifecycleKey(extra.id),JSON.stringify(finished));
 const archivedRows=workspaceFromBackup(readDeviceBackup(archived)),activeRows=workspaceFromBackup(backupOf(active));
 const excessRows=workspaceFromBackup(backupOf([...active,extra]));
 assert.doesNotThrow(()=>assertWorkspaceJourneyCapacity(activeRows,archivedRows));
 assert.throws(()=>assertWorkspaceJourneyCapacity(archivedRows,excessRows),/3 active trips/);
 const phone=copyOf(active),before=phone.getItem(itineraryKey);
 assert.throws(()=>replaceTravelWorkspace(phone,excessRows),/3 active trips/);
 assert.equal(phone.getItem(itineraryKey),before);
 replaceTravelWorkspace(phone,archivedRows);
 assert.equal(activeJourneyCount(JSON.parse(phone.getItem(itineraryKey)!),phone),3);
 assert.equal(JSON.parse(phone.getItem(itineraryKey)!).length,4);
 assert.doesNotThrow(()=>assertWorkspaceJourneyCapacity(excessRows,excessRows));
 const empty=device();
 // Same account's already-existing legacy records can be read onto another
 // device without turning a new active union into a permitted CUD operation.
 replaceTravelWorkspace(empty,excessRows,null,true,excessRows);
 assert.equal(activeJourneyCount(JSON.parse(empty.getItem(itineraryKey)!),empty),4);
 assert.equal(JSON.parse(backupFromWorkspace(excessRows).entries[itineraryKey]).length,4);
});
