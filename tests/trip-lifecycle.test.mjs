import test from 'node:test';
import assert from 'node:assert/strict';
import {
 buildTripReport,finishTrip,lifecycleKey,normalizeTripLifecycle,readTripLifecycle,readTripLifecycleForWrite,removeTripLifecycle,unlinkedNotesId,
 setStopVisited,setTripDayNote,setTripDayReviewed,startOrReopenTrip,tripReviewClock,writeTripLifecycle,
} from '../src/utils/tripLifecycle.mjs';

function storage(){
 const data=new Map();
 return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
}
const dates=['2026-10-10','2026-10-11','2026-10-12'];
const park={id:'park-oct10',title:'Morning at the park',date:dates[0],placeId:'park'};
const revisit={id:'park-oct11',title:'Park again',date:dates[1],placeId:'park'};

test('trips have independent local records, and planning does not create visit records',()=>{
 const store=storage(),planning=readTripLifecycle('osaka',store);
 assert.equal(store.getItem(lifecycleKey('osaka')),null);
 assert.equal(planning.stage,'planning');
 assert.equal(setStopVisited(planning,park,true),planning);
 assert.equal(finishTrip(planning,dates[2],dates,[park.id]),planning);
 const traveling=startOrReopenTrip(planning);
 writeTripLifecycle('osaka',setStopVisited(traveling,park,true),store);
 assert.equal(readTripLifecycle('osaka',store).visits[0].id,park.id);
 assert.equal(readTripLifecycle('melbourne',store).visits.length,0);
 removeTripLifecycle('osaka',store);
 assert.equal(readTripLifecycle('osaka',store).stage,'planning');
});

test('actual revisit, daily review and summary all require explicit user choices',()=>{
 let trip=startOrReopenTrip(normalizeTripLifecycle(null));
 trip=setStopVisited(trip,park,true);
 trip=setStopVisited(trip,{...park,date:dates[1]},true);
 assert.deepEqual(trip.visits,[park]);
 trip=setStopVisited(trip,revisit,true);
 trip=setTripDayNote(trip,{date:dates[0],text:'Saw ducks'});
 trip=setTripDayReviewed(trip,dates[1],true);
 assert.deepEqual(trip.reviewedDates,[dates[1]]);
 assert.deepEqual(trip.visits,[park,revisit]);
 const archived=finishTrip(trip,dates[2],dates,[park.id,revisit.id,'museum']);
 assert.equal(archived.stage,'finished');
 assert.deepEqual(archived.report,{from:dates[0],to:dates[2],days:3,planned:3,unconfirmed:1});
 assert.equal(setStopVisited(archived,revisit,false),archived);
 assert.doesNotMatch(buildTripReport('Weekend','Osaka',archived),/Saw ducks|Daily notes/);
 const report=buildTripReport('Weekend','Osaka',archived,{includeNotes:true});
 assert.match(report,/Visits recorded: 2/);
 assert.match(report,/Planned stops not marked visited: 1/);
 assert.match(report,/2026-10-10 · Saw ducks/);
 assert.match(report,/2026-10-11 · Park again/);
 assert.equal(buildTripReport('Weekend','Osaka',trip),'');
 const reopened=startOrReopenTrip(archived);
 assert.equal(reopened.stage,'traveling');
 assert.equal(reopened.report,null);
 assert.deepEqual(reopened.visits,[park,revisit]);
 assert.deepEqual(setStopVisited(reopened,park,false).visits,[revisit]);
 assert.deepEqual(setTripDayNote(reopened,{date:dates[0],text:' '}).notes,[]);
 assert.deepEqual(setTripDayReviewed(reopened,dates[1],false).reviewedDates,[]);
});

test('invalid local data or storage errors do not mark visits or claim to save',()=>{
 const store=storage();
 store.setItem(lifecycleKey('osaka'),'{broken');
 assert.equal(readTripLifecycle('osaka',store).stage,'planning');
 store.setItem(lifecycleKey('osaka'),JSON.stringify({stage:'finished',report:{from:'2026-02-31'},visits:[park]}));
 assert.equal(readTripLifecycle('osaka',store).visits.length,0);
 const life=normalizeTripLifecycle({stage:'traveling',visits:[park,{...park,date:'2026-02-31'}],reviewedDates:['2026-02-31']});
 assert.deepEqual(life.visits,[park]);assert.deepEqual(life.reviewedDates,[]);
 assert.throws(()=>writeTripLifecycle('osaka',life,{setItem(){throw Error('quota');}}),/quota/);
});

test('evening review is based on the destination date, with a device fallback',()=>{
 const now=new Date('2026-12-12T09:15:00.000Z');
 assert.deepEqual(tripReviewClock('Asia/Tokyo',now),{today:'2026-12-12',evening:true});
 assert.deepEqual(tripReviewClock('America/Los_Angeles',now),{today:'2026-12-12',evening:false});
 assert.deepEqual(tripReviewClock('Pacific/Honolulu',now),{today:'2026-12-11',evening:true});
 assert.deepEqual(tripReviewClock('Bad/Zone',now),tripReviewClock(undefined,now));
});


test('optional short day-note titles are backward compatible and bounded',()=>{
 const date='2026-12-13';
 const active=normalizeTripLifecycle({stage:'traveling',notes:[{date,text:'A note from an older version.'}]});
 assert.deepEqual(active.notes,[{date,text:'A note from an older version.'}]);
 const titled=setTripDayNote(active,{date,title:'A'.repeat(80),text:'B'.repeat(380)});
 assert.deepEqual(titled.notes,[{date,title:'A'.repeat(40),text:'B'.repeat(300)}]);
 assert.deepEqual(setTripDayNote(titled,{date,title:' ',text:' '}).notes,[]);
});

test('notes saved from Spending survive while planning without starting the trip',()=>{
 const store=storage(),date=dates[0],id='planning-note';
 const note={date,title:'A happy day',text:'Saw a flower.'};
 const before=readTripLifecycle(id,store);
 const saved=writeTripLifecycle(id,setTripDayNote(before,note),store);
 assert.equal(saved.stage,'planning');
 assert.deepEqual(saved.visits,[]);
 assert.deepEqual(readTripLifecycle(id,store).notes,[note]);
 const active=startOrReopenTrip(saved);
 const revised={...note,text:'Saw a pink flower.'};
 assert.deepEqual(setTripDayNote(active,revised).notes,[revised]);
});


test('backfilling an archived day changes notes only and keeps any note without a trip separate',()=>{
 const first=startOrReopenTrip(normalizeTripLifecycle(null));
 const archived=finishTrip(setStopVisited(first,park,true),dates[2],dates,[park.id]);
 assert.equal(setTripDayNote(archived,{date:dates[0],text:'After returning'}),archived);
 const later=setTripDayNote(archived,{date:dates[0],text:'After returning'},{allowArchived:true});
 assert.equal(later.stage,'finished');
 assert.deepEqual(later.report,archived.report);
 assert.deepEqual(later.visits,archived.visits);
 assert.match(buildTripReport('Weekend','Osaka',later,{includeNotes:true}),/After returning/);
 const store=storage();
 writeTripLifecycle(unlinkedNotesId,setTripDayNote(readTripLifecycle(unlinkedNotesId,store),{date:dates[1],text:'Independent date'}),store);
 writeTripLifecycle('osaka',later,store);
 assert.equal(readTripLifecycle(unlinkedNotesId,store).notes[0].text,'Independent date');
 assert.equal(readTripLifecycle('osaka',store).notes[0].text,'After returning');
});

test('an unreadable existing note list is not considered empty when adding a note',()=>{
 const store=storage(),key=lifecycleKey(unlinkedNotesId),raw='{"notes":[{"invalid":true}]}';
 store.setItem(key,raw);
 assert.throws(()=>readTripLifecycleForWrite(unlinkedNotesId,store),/without removing data/);
 assert.equal(store.getItem(key),raw);
 const full=normalizeTripLifecycle({notes:Array.from({length:300},(_,i)=>{
  const date=new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10);
  return {date,text:'Saved'};
 })});
 assert.throws(()=>setTripDayNote(full,{date:'2026-12-11',text:'New'}),/300/);
 assert.equal(setTripDayNote(full,{date:'2025-01-01',text:'Updated'}).notes.length,300);
});

test('ordinary lifecycle mutation refuses malformed visits, review dates, and archive status without dropping stored records',()=>{
 const store=storage(),key=lifecycleKey('osaka');
 for(const record of [
  {stage:'traveling',visits:[park,{...park,title:''}]},
  {stage:'traveling',visits:[park,park]},
  {stage:'traveling',reviewedDates:['2026-02-31']},
  {stage:'traveling',reviewedDates:[dates[0],dates[0]]},
  {stage:'finished',visits:[park],finishedOn:dates[2],report:{from:'2026-02-31'}},
  {stage:'planning',visits:[park]},
  {stage:'traveling',report:{from:dates[0],to:dates[2],days:3,planned:0,unconfirmed:0}},
 ]){
  const raw=JSON.stringify(record);store.setItem(key,raw);
  assert.throws(()=>readTripLifecycleForWrite('osaka',store),/without removing data/);
  assert.equal(store.getItem(key),raw);
 }
 const invalid={...startOrReopenTrip(normalizeTripLifecycle(null)),reviewedDates:['2026-02-31']};
 assert.throws(()=>writeTripLifecycle('osaka',invalid,store),/without removing data/);
});

test('visit and reviewed-date capacities reject a new record rather than silently discarding it',()=>{
 let full=normalizeTripLifecycle({stage:'traveling',visits:Array.from({length:2000},(_,i)=>({...park,id:'visit-'+i})),
  reviewedDates:Array.from({length:300},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10))});
 assert.equal(full.visits.length,2000);assert.equal(full.reviewedDates.length,300);
 assert.throws(()=>setStopVisited(full,revisit,true),/2,000/);
 assert.throws(()=>setTripDayReviewed(full,'2027-01-01',true),/300/);
 assert.equal(setStopVisited(full,full.visits[0],true),full);
 assert.equal(setTripDayReviewed(full,full.reviewedDates[0],true).reviewedDates.length,300);
 assert.equal(setStopVisited(full,full.visits[0],false).visits.length,1999);
 assert.equal(setTripDayReviewed(full,full.reviewedDates[0],false).reviewedDates.length,299);
});
