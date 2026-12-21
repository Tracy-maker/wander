import test from 'node:test';
import assert from 'node:assert/strict';
import {saveItinerary,updateItinerary,readItineraries,validateEditableItinerary,type SavedItinerary,type EditableActivity} from '../src/utils/pipItinerary.ts';
import {deferredStamp,hideDeferredStop,restoreDeferredSnapshot,withDeferredStops} from '../src/utils/whatIfDeferred.ts';
import {toPortableTrip} from '../src/utils/portableTrip.ts';
import {confirmScenario,reviewScenario,undoScenario} from '../src/utils/whatIfReview.ts';
import {suggestDeferredMove,confirmDeferredMove} from '../src/utils/whatIfDeferredReplan.ts';
import type {MappedPlace} from '../src/utils/discovery.ts';
import type {Expense} from '../src/utils/tripPlan.mjs';

const pins=(id:string,lat:number,time:string):EditableActivity=>({id,title:id,time,category:'Museum',place:{id:id==='gallery'?'node/123':id,name:id,latitude:lat,longitude:115.85},estimate:null});
const original={source:'manual' as const,destination:'Perth, Australia',name:'Perth',startDate:'2027-06-19',accommodation:'',transport:'Walk',currency:'AUD',budget:150,days:[
 {id:'sun',day:1,items:[pins('gallery',-31.95,'13:00–13:45'),pins('library',-31.96,'15:00–16:00')]},
 {id:'mon',day:2,items:[pins('park',-31.94,'10:00–11:00'),pins('museum',-31.93,'16:00–17:00')]},
 ]};
const life={stage:'planning' as const,visits:[],reviewedDates:[]};
const cx={localToday:'2027-06-19',localMinute:500,dayId:'sun',lockedIds:[],movableIds:['gallery','library']};
const city={name:'Perth',country:'AU',lat:-31.95,lng:115.85,zone:'Australia/Perth'};
const expense:Expense={id:'old',name:'gallery',day:'2027-06-19',amount:500,currency:'AUD',category:'Tickets'};
const place:MappedPlace={id:'node/123',name:'gallery',latitude:-31.95,longitude:115.85,rating:null,admission:'free',
 rainVisit:{entity:'node/123',latitude:-31.95,longitude:115.85,hours:'24/7',hoursChecked:'2027-06-17',feeChecked:'2027-06-17'}};
const signal=()=>new AbortController().signal;
const leg=async()=>({metres:600,seconds:600,source:'verified test walking network'});
function localStorage(){
 const data=new Map<string,string>();
 return {getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value);}};
}

test('atomic Apply retains the complete skipped stop, survives reread/sync export, and restores it on Undo',async()=>{
 const storage=localStorage(),saved=saveItinerary(storage,original,{allowConfirmedPlaces:true});
 const [plan]=readItineraries(storage);
 const proposal={status:'ready' as const,items:plan.days[0].items.slice(1),summary:'Skip gallery'};
 const review=await reviewScenario(plan,life,cx,proposal,leg,signal());
 assert.equal(review.status,'ready');if(review.status!=='ready')return;
 const change=confirmScenario(plan,life,cx,review,true,false);
 assert.ok(change);
 const queue=withDeferredStops(plan,change.days,cx.dayId,'skip');
 updateItinerary(storage,saved.id,()=>({days:change.days,whatIfDeferred:queue}));
 const [latest]=readItineraries(storage);
 assert.deepEqual(latest.whatIfDeferred,[{stop:plan.days[0].items[0],originalDate:'2027-06-19',kind:'skip'}]);
 assert.deepEqual(toPortableTrip(latest).whatIfDeferred,latest.whatIfDeferred);
 const originalQueue=plan.whatIfDeferred;
 assert.equal(deferredStamp(latest),deferredStamp({whatIfDeferred:queue}));
 const undo=undoScenario(restoreDeferredSnapshot(latest,originalQueue),life,cx,change.token);
 assert.ok(undo);
 updateItinerary(storage,saved.id,()=>({days:undo.days,whatIfDeferred:originalQueue}));
 assert.equal(readItineraries(storage)[0].whatIfDeferred,undefined);
 assert.deepEqual(readItineraries(storage)[0].days,plan.days);
});

function deferredPlan(kind:'skip'|'rain'='skip'):SavedItinerary{
 const storage=localStorage(),row=saveItinerary(storage,original,{allowConfirmedPlaces:true});
 const days=row.days.map((d,i)=>i===0?{...d,items:d.items.slice(1)}:d);
 updateItinerary(storage,row.id,plan=>({days,whatIfDeferred:withDeferredStops(plan,days,cx.dayId,kind)}));
 return readItineraries(storage)[0];
}

test('hide is explicit, does not discard details, and rejects a stale queue',()=>{
 const plan=deferredPlan(),expected=deferredStamp(plan);
 assert.equal(hideDeferredStop(plan,'gallery','[]'),null);
 const queue=hideDeferredStop(plan,'gallery',expected);
 assert.equal(queue?.[0].hidden,true);
 assert.equal(queue?.[0].stop.title,'gallery');
 assert.equal(hideDeferredStop({...plan,whatIfDeferred:queue!},'gallery',expected),null);
 assert.throws(()=>validateEditableItinerary({...plan,whatIfDeferred:[queue![0],queue![0]]}));
});

test('replan keeps saved appointments unchanged, previews a checked scheduled gap, and rejects stale changes',async()=>{
 const plan=deferredPlan(),context={...cx,dayId:'mon'};
 const evidence={city,expenses:[],places:[place],notBefore:12*60};
 const review=await suggestDeferredMove(plan,life,context,'gallery',evidence,leg,signal());
 assert.ok(review);assert.equal(review.from,'12:00');assert.equal(review.until,'12:45');
 assert.deepEqual(plan.days[1].items.map(i=>i.id),['park','museum']);
 assert.equal(confirmDeferredMove(plan,life,context,[],review,false),null);
 assert.equal(confirmDeferredMove(plan,life,context,[expense],review,true),null);
 const patch=confirmDeferredMove(plan,life,context,[],review,true);
 assert.ok(patch);assert.deepEqual(patch.days[1].items.map(i=>i.id),['park','gallery','museum']);
 assert.deepEqual(patch.days[0],plan.days[0]);
 assert.deepEqual(patch.whatIfDeferred,[]);
 assert.equal(await suggestDeferredMove(plan,life,context,'gallery',{...evidence,expenses:[expense]},leg,signal()),null);
 assert.equal(await suggestDeferredMove(plan,life,context,'gallery',{...evidence,places:[]},leg,signal()),null);
 assert.equal(await suggestDeferredMove(plan,life,context,'gallery',evidence,async()=>null,signal()),null);
});

test('weather-related deferrals require applicable suitability evidence for preview and confirmation',async()=>{
 const plan=deferredPlan('rain'),context={...cx,dayId:'mon'};
 const evidence={city,expenses:[],places:[place]};
 assert.equal(await suggestDeferredMove(plan,life,context,'gallery',evidence,leg,signal()),null);
 const preview=await suggestDeferredMove(plan,life,context,'gallery',{...evidence,isWeatherSuitable:()=>true},leg,signal());
 assert.ok(preview);
 assert.equal(confirmDeferredMove(plan,life,context,[],preview,true,()=>false),null);
 assert.ok(confirmDeferredMove(plan,life,context,[],preview,true,()=>true));
});


test('a same-day confirmed reschedule leaves enough time to reach the candidate after the clock advances',async()=>{
 const plan=deferredPlan(),context={...cx,localToday:'2027-06-20',localMinute:11*60,dayId:'mon'};
 const evidence={city,expenses:[],places:[place],notBefore:12*60};
 const review=await suggestDeferredMove(plan,life,context,'gallery',evidence,leg,signal());
 assert.ok(review);
 assert.equal(confirmDeferredMove(plan,life,{...context,localMinute:11*60+51},[],review,true),null);
 assert.ok(confirmDeferredMove(plan,life,{...context,localMinute:11*60+49},[],review,true));
});

import {resolveStayDayAnchors} from '../src/utils/stayRouting.ts';
import {staySimulation} from '../src/utils/whatIfStayEvidence.ts';
import {osmDeferredVisit,osmRainVisit} from '../src/utils/osmRainVisit.ts';
import {normalizeOsm} from '../src/utils/mapData.ts';
import type {StayDraft} from '../src/utils/stayDraft.ts';
import type {WalkQuery} from '../src/utils/walkLessSimulation.ts';

const hotel=(id:string,checkIn:string,checkOut:string,lat:number,extra:Partial<StayDraft>={}):StayDraft=>({
 id:id.replaceAll(' ','-'),name:id,checkIn,checkOut,point:{name:id,latitude:lat,longitude:115.85,confirmation:'user-confirmed'},estimate:null,...extra
});
const hotelRows=[
 hotel('Old hotel','2027-06-17','2027-06-20',-31.98,{checkOutTime:'10:00'}),
 hotel('New hotel','2027-06-20','2027-06-22',-31.99,{checkInTime:'14:00'}),
];
const stayOn=(date:string,stays=hotelRows)=>staySimulation(date,resolveStayDayAnchors(stays,date),stays);
const targetDate='2027-06-20';
const targetCtx={...cx,dayId:'mon',stay:stayOn(targetDate)};
const sourceStay=stayOn('2027-06-19');

test('deferred move on a hotel change day verifies both hotels and every remaining leg, then atomically preserves the source and bookings',async()=>{
 const plan={...deferredPlan(),accommodation:'Legacy hotel note'};
 const calls:WalkQuery[]=[];
 const check=async(q:WalkQuery)=>{calls.push(q);return leg();};
 const e={city,expenses:[],places:[place],notBefore:12*60,sourceStay};
 const preview=await suggestDeferredMove(plan,life,targetCtx,'gallery',e,check,signal());
 assert.ok(preview);
 assert.equal(preview.departHotel,'Old hotel');assert.equal(preview.departAt,'09:50');
 assert.equal(preview.returnHotel,'New hotel');assert.equal(preview.returnAt,'17:10');
 assert.equal(preview.walkingMinutes,20);assert.equal(preview.beforeWalkingMinutes,30);assert.equal(preview.dayWalkingMinutes,40);
 assert.ok(calls.some(q=>q.origin[0]===-31.98&&q.destination[0]===-31.94));
 assert.ok(calls.some(q=>q.origin[0]===-31.93&&q.destination[0]===-31.99));
 assert.ok(calls.every(q=>q.date===targetDate));
 assert.equal(confirmDeferredMove(plan,life,{...targetCtx,stay:{...targetCtx.stay!,return:null}},[],preview,true,undefined,sourceStay),null);
 assert.equal(confirmDeferredMove(plan,life,targetCtx,[],preview,true,undefined,{...sourceStay!,start:null}),null);
 const changed=confirmDeferredMove(plan,life,targetCtx,[],preview,true,undefined,sourceStay);
 assert.ok(changed);assert.deepEqual(changed.days[0],plan.days[0]);
 assert.deepEqual(changed.days[1].items.map(r=>r.id),['park','gallery','museum']);
 assert.deepEqual(changed.days[1].items.filter(s=>s.id!=='gallery'),plan.days[1].items);
 assert.deepEqual(changed.whatIfDeferred,[]);
 assert.ok(changed.days.flatMap(d=>d.items).every(i=>!i.id.startsWith('what-if-hotel:')));
});

test('hotel boundaries support a single visit or a confirmed otherwise empty day; an unrelated stay does not prevent normal rescheduling',async()=>{
 const p=deferredPlan();
 for(const items of [p.days[1].items.slice(1),[]]){
  const plan={...p,days:[p.days[0],{...p.days[1],items}]};
  const e={city,expenses:[],places:[place],notBefore:12*60,sourceStay};
  const preview=await suggestDeferredMove(plan,life,targetCtx,'gallery',e,leg,signal());
  assert.ok(preview);
  assert.equal(preview.departHotel,'Old hotel');
  assert.equal(preview.returnHotel,'New hotel');
  assert.ok(preview.dayWalkingMinutes>=20);
 }
 const far=stayOn(targetDate,[hotel('Later hotel','2027-06-23','2027-06-24',-31.98,{point:null})]);
 assert.equal(far?.uncertain,false);assert.equal(far?.start,null);assert.equal(far?.return,null);
 assert.ok(await suggestDeferredMove({...p,accommodation:'Legacy note'},life,{...cx,dayId:'mon',stay:far},'gallery',{city,expenses:[],places:[place]},leg,signal()));
});

test('reject unsafe target date, changed source records, already paid stop, duplicate visit and missing hotel paths without affecting another day',async()=>{
 const p=deferredPlan();
 const e={city,expenses:[],places:[place],notBefore:12*60,sourceStay};
 assert.equal(await suggestDeferredMove(p,life,{...targetCtx,stay:{...targetCtx.stay!,uncertain:true}},'gallery',e,leg,signal()),null);
 const missingHotel=async (q:WalkQuery)=>q.origin[0]===-31.98||q.destination[0]===-31.99?null:leg();
 assert.equal(await suggestDeferredMove(p,life,targetCtx,'gallery',e,missingHotel,signal()),null);
 assert.equal(await suggestDeferredMove(p,{...life,reviewedDates:[targetDate]},targetCtx,'gallery',e,leg,signal()),null);
 const paid={...expense,category:'Food' as const,name:'Gallery admission',day:'2027-06-18'};
 assert.equal(await suggestDeferredMove(p,life,targetCtx,'gallery',{...e,expenses:[paid]},leg,signal()),null);
 const duplicate={...p,days:[p.days[0],{...p.days[1],items:p.days[1].items.map(s=>({...s,place:{...s.place!,id:place.id}}))}]};
 assert.equal(await suggestDeferredMove(duplicate,life,targetCtx,'gallery',e,leg,signal()),null);
 const invalidDate={...p,whatIfDeferred:p.whatIfDeferred!.map(r=>({...r,originalDate:'2027-06-18'}))};
 assert.equal(await suggestDeferredMove(invalidDate,life,targetCtx,'gallery',e,leg,signal()),null);
 const reviewed=await suggestDeferredMove(p,life,targetCtx,'gallery',e,leg,signal());
 assert.ok(reviewed);
 const changedSource={...p,days:[{...p.days[0],items:[]},p.days[1]]};
 assert.equal(confirmDeferredMove(changedSource,life,targetCtx,[],reviewed,true,undefined,sourceStay),null);
 assert.ok(await suggestDeferredMove(p,life,{...cx,dayId:'mon'},'gallery',{city,expenses:[],places:[place]},leg,signal()));
});

test('confirmed departure and arrival bounds use the destination clock; check-out passed and no confirmed previous location blocks only this date',async()=>{
 const plan=deferredPlan();
 const hotelChange={...plan,days:[plan.days[0],{...plan.days[1],items:[]}]};
 const ctx={...targetCtx,localToday:targetDate,localMinute:10*60+1};
 assert.equal(await suggestDeferredMove(hotelChange,life,ctx,'gallery',{city,expenses:[],places:[place],sourceStay},leg,signal()),null);
 const alreadyDeparted=await suggestDeferredMove(plan,life,{...ctx,localMinute:11*60},'gallery',{city,expenses:[],places:[place],sourceStay},leg,signal());
 assert.ok(alreadyDeparted);assert.equal(alreadyDeparted.departHotel,undefined);assert.equal(alreadyDeparted.returnHotel,'New hotel');
 assert.equal(await suggestDeferredMove({...hotelChange,arrival:{date:targetDate,time:'23:50',planThatDay:true}},life,targetCtx,'gallery',{city,expenses:[],places:[place]},leg,signal()),null);
});

test('outdoor venue evidence requires exact public access, free admission and checked hours; never certifies an indoor rain replacement',async()=>{
 const tags={leisure:'park',fee:'no',access:'public',opening_hours:'24/7','check_date:opening_hours':'2027-06-17','check_date:fee':'2027-06-17'};
 assert.equal(osmRainVisit('node/123',tags,-31.95,115.85),undefined);
 assert.ok(osmDeferredVisit('node/123',tags,-31.95,115.85));
 for(const change of [{fee:'yes'},{access:'private'},{reservation:'yes'},{'reservation:conditional':'yes @ summer'},{'check_date:fee':''},{opening_hours:''}])
  assert.equal(osmDeferredVisit('node/123',{...tags,...change},-31.95,115.85),undefined);
 const [outdoor]=normalizeOsm({elements:[{type:'node',id:123,lat:-31.95,lon:115.85,tags:{...tags,name:'gallery'}}]});
 assert.ok(outdoor.deferredVisit);assert.equal(outdoor.rainVisit,undefined);
 assert.ok(await suggestDeferredMove(deferredPlan(),life,{...cx,dayId:'mon'},'gallery',{city,expenses:[],places:[outdoor]},leg,signal()));
});

test('an optional same-date weather requirement checks the incoming and outgoing range and is rechecked at confirmation',async()=>{
 const p=deferredPlan(),context={...cx,dayId:'mon'};
 const windows:number[][]=[];
 const preview=await suggestDeferredMove(p,life,context,'gallery',{city,expenses:[],places:[place],notBefore:720,isWeatherSuitable:(_d,from,until)=>{windows.push([from,until]);return true;}},leg,signal());
 assert.ok(preview);assert.deepEqual(windows,[[710,775]]);
 assert.equal(confirmDeferredMove(p,life,context,[],preview,true,()=>false),null);
 assert.ok(confirmDeferredMove(p,life,context,[],preview,true,()=>true));
});
