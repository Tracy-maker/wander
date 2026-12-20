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
