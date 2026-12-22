import assert from 'node:assert/strict';
import test from 'node:test';
import {simulateWalkLess,confirmWalkLess,undoWalkLess,type WalkLookup,type WalkQuery} from '../src/utils/walkLessSimulation.ts';
import {walkingNetworkEvidence,walkNetworkLookup,cachedWalkingDay,fetchWalkingRoute} from '../src/utils/walkingNetworkEvidence.ts';
import type {SavedItinerary,EditableActivity} from '../src/utils/pipItinerary.ts';
import type {TripLifecycle} from '../src/utils/tripLifecycle.ts';

const date='2027-02-02';
const item=(id:string,time:string,idx:number):EditableActivity=>({
 id,time,title:id,category:'Museum',estimate:null,place:{id,name:id,latitude:-32+idx/100,longitude:115},
});
function specimen(){
 const plan:SavedItinerary={id:'trip',name:'Trip',destination:'Perth',startDate:date,accommodation:'',transport:'',
  budget:150,currency:'AUD',days:[{id:'day',day:1,items:Array.from('abcde',(id,i)=>item(id,`0${i+5}:00–0${i+5}:30`,i))},
  {id:'other',day:2,items:[item('x','10:00',0)]}]};
 const life:TripLifecycle={stage:'planning',reviewedDates:[],visits:[],notes:[],finishedOn:'',report:null};
 return {plan,life,context:{dayId:'day',localToday:'2027-02-01',lockedIds:['a','e'],movableIds:['b','c','d']}};
}
function weights(inputs:WalkQuery[],m:Record<string,number>={},seconds=300):WalkLookup{
 return async query=>{
  inputs.push(query);
  const letter=(point:readonly [number,number])=>'abcde'[Math.round((point[0]+32)*100)];
  const key=letter(query.origin)+letter(query.destination);
  return {metres:m[key]??1000,seconds,source:'perth'};
 };
}
const measure=async (inputs:WalkQuery[]=[],m:Record<string,number>={},seconds=300)=>{
 const state=specimen(),before=structuredClone(state.plan);
 const out=await simulateWalkLess(state.plan,state.life,state.context,weights(inputs,m,seconds),new AbortController().signal);
 assert.deepEqual(state.plan,before);
 return {out,before,...state};
};

test('Walk Less compares original, simple and bounded real-distance candidates without writing',async()=>{
 const inputs:WalkQuery[]=[];
 const {out,plan,before,context,life}=await measure(inputs,{ac:800,cb:800,bd:600,dc:400,ce:500});
 assert.equal(out.status,'ready');
 if(out.status!=='ready')return;
 assert.equal(out.checked,3);
 assert.equal(out.original.metres,4000);
 assert.equal(out.simple.metres,3200);
 assert.equal(out.proposed.metres,2500);
 assert.equal(out.proposed.seconds,1200);
 assert.deepEqual(out.order,['a','b','d','c','e']);
 assert.deepEqual(out.changes.map(row=>[row.title,row.from,row.to]),[['d',4,3],['c',3,4]]);
 assert.equal(inputs.length,9);
 assert.equal(new Set(inputs.map(x=>JSON.stringify(x))).size,inputs.length);
 assert.ok(inputs.every(x=>x.date===date&&x.time==='09:00'));
 assert.equal(confirmWalkLess(plan,life,context,out,false),null);
 assert.equal(confirmWalkLess(plan,life,context,{...out},true),null);
 assert.equal(confirmWalkLess({...plan,budget:111},life,context,out,true),null);
 assert.equal(confirmWalkLess(plan,life,{...context,lockedIds:['a','d','e']},out,true),null);
 const applied=confirmWalkLess(plan,life,context,out,true);
 assert.ok(applied);
 const next={...plan,days:applied.days};
 assert.deepEqual(next.days[0].items[0],before.days[0].items[0]);
 assert.deepEqual(next.days[0].items[4],before.days[0].items[4]);
 assert.deepEqual(next.days[1],before.days[1]);
 assert.deepEqual(next.days[0].items.map(x=>x.time),before.days[0].items.map(x=>x.time));
 assert.equal(undoWalkLess(next,life,context,applied.undo,false),null);
 assert.deepEqual(undoWalkLess(next,life,context,applied.undo,true),{days:before.days});
 assert.equal(undoWalkLess({...next,budget:162},life,context,applied.undo,true),null);
});
test('No authorized swap between locked stops, conflicting time gaps, or missing evidence',async()=>{
 const state=specimen();
 const c={...state.context,lockedIds:['a','c','e']};
 let requests=0;
 const noLookup=async()=>{requests++;return null;};
 const signal=new AbortController().signal;
 assert.deepEqual(await simulateWalkLess(state.plan,state.life,c,noLookup,signal),{status:'unavailable',reason:'select-stops'});
 assert.equal(requests,0);
 assert.deepEqual(await simulateWalkLess(state.plan,state.life,state.context,noLookup,signal),{status:'unavailable',reason:'coverage'});
 assert.equal(requests,1);
 const measured=(await measure([],{ac:100},1801)).out;
 assert.equal(measured.status,'unchanged');
 if(measured.status!=='unchanged')return;
 assert.equal(measured.reason,'original-time-conflict');
 assert.equal(measured.original.fits,false);
 state.plan.days[0].items[1].time='6:00';
 assert.deepEqual(await simulateWalkLess(state.plan,state.life,state.context,noLookup,signal),{status:'unavailable',reason:'uncertain-times'});
 assert.equal(requests,1);
});
test('A shorter alternative with a transfer that exceeds its slot is not selected',async()=>{
 const {context,life,plan}=specimen(),signal=new AbortController().signal;
 const out=await simulateWalkLess(plan,life,context,async q=>{
  const isAC=Math.round((q.origin[0]+32)*100)===0&&Math.round((q.destination[0]+32)*100)===2;
  return {metres:isAC?10:1000,seconds:isAC?1810:300,source:'perth'};
 },signal);
 assert.equal(out.status,'unchanged');
 if(out.status!=='unchanged')return;
 assert.equal(out.reason,'no-shorter-option');
 assert.equal(out.original.metres,4000);
 assert.equal(out.alternative.metres,4000);
 assert.equal(out.alternative.fits,true);
 assert.equal(out.checked,3);
});
const query={origin:[-32,115],destination:[-31,115],date,time:'09:00'} as const;
const response={status:'ok',coverage:'network',region:'perth',routes:[{
 totalSeconds:300,arriveAt:date+'T09:05:00+08:00',
 legs:[{mode:'WALK',distance:420,geometrySource:'street_network',legGeometry:{points:'??AA'}}],
}]};
test('Gateway evidence rejects unverifiable geometry, partial data and mismatched walking modes/dates',()=>{
 assert.deepEqual(walkingNetworkEvidence(response,query),{seconds:300,metres:420,source:'perth',paths:[[[0,0],[.00001,.00001]]]});
 for(const tweak of [
  {...response,coverage:'partial'},
  {...response,routes:[{...response.routes[0],arriveAt:'2027-02-03T09:05:00+08:00'}]},
  {...response,routes:[{...response.routes[0],legs:[{...response.routes[0].legs[0],mode:'BUS'}]}]},
  {...response,routes:[{...response.routes[0],legs:[{...response.routes[0].legs[0],legGeometry:{points:'?'}}]}]},
  {...response,routes:[{...response.routes[0],legs:[{...response.routes[0].legs[0],distance:NaN}]}]},
 ])assert.equal(walkingNetworkEvidence(tweak,query),null);
});
test('Walking lookups reuse verified exact legs within the local memory cache',async()=>{
 let calls=0;
 const get=walkNetworkLookup(async (_url,init)=>{
  calls++;
  assert.equal(JSON.parse(String(init?.body)).mode,'walk');
  return new Response(JSON.stringify(response));
 });
 const signal=new AbortController().signal;
 await fetchWalkingRoute(query,signal,async ()=>{calls++;return new Response(JSON.stringify(response));});
 assert.equal((await get(query,signal))?.metres,420);
 assert.deepEqual(cachedWalkingDay([query.origin,query.destination],date),{metres:420,seconds:300});
 assert.equal(cachedWalkingDay([query.destination,query.origin],date),null);
 assert.equal(calls,1);
});
test('Walking lookup allows the preview gateway to finish but honors cancellation',async t=>{
 const deadlines:number[]=[];
 t.mock.method(AbortSignal,'timeout',(ms:number)=>{
  deadlines.push(ms);
  return new AbortController().signal;
 });
 const controller=new AbortController();
 const lookup=walkNetworkLookup(async (_url,init)=>{
  controller.abort();
  assert.equal(init?.signal?.aborted,true);
  throw init?.signal?.reason;
 });
 await assert.rejects(lookup({...query,time:'09:15'},controller.signal),{name:'AbortError'});
 // The protected regional gateway may spend 37s plus a 4.2s guarded fallback.
 // The 43s client deadline leaves that verified server response time to arrive.
 assert.deepEqual(deadlines,[43000]);
});

test('An eight-stop day can compare a valid swap with no more than ten network lookups',async()=>{
 const {plan,life,context}=specimen();
 plan.days[0].items=Array.from('abcdefgh',(id,i)=>item(id,`${String(i+5).padStart(2,'0')}:00–${String(i+5).padStart(2,'0')}:30`,i));
 const queries:WalkQuery[]=[];
 const review=await simulateWalkLess(plan,life,{...context,lockedIds:['a','h'],movableIds:['b','c','d','e','f','g']},async q=>{
  queries.push(q);
  const at=(p:readonly [number,number])=>Math.round((p[0]+32)*100);
  const cheaper=['02','21','13'].includes(String(at(q.origin))+at(q.destination));
  return {metres:cheaper?400:1000,seconds:300,source:'regional-network'};
 },new AbortController().signal);
 assert.equal(queries.length,10);
 assert.equal(review.status,'ready');
 if(review.status==='ready')assert.deepEqual(review.order,['a','c','b','d','e','f','g','h']);
});

test('An unchecked alternative cannot block an independently verified shorter route',async()=>{
 const {plan,life,context}=specimen(),before=structuredClone(plan);
 const calls:string[]=[];
 const out=await simulateWalkLess(plan,life,context,async q=>{
  const letter=(p:readonly [number,number])=>'abcde'[Math.round((p[0]+32)*100)];
  const pair=letter(q.origin)+letter(q.destination);
  calls.push(pair);
  if(pair==='ac')return null;
  return {metres:({bd:600,dc:400,ce:500} as Record<string,number>)[pair]??1000,seconds:300,source:'perth'};
 },new AbortController().signal);
 assert.equal(out.status,'ready');
 if(out.status!=='ready')return;
 assert.deepEqual(calls,['ab','bc','cd','de','ac','bd','dc','ce']);
 assert.equal(out.checked,2);
 assert.equal(out.skipped,1);
 assert.equal(out.proposed.metres,2500);
 assert.deepEqual(out.order,['a','b','d','c','e']);
 assert.deepEqual(plan,before);
 const applied=confirmWalkLess(plan,life,context,out,true);
 assert.ok(applied);
 assert.deepEqual(undoWalkLess({...plan,days:applied.days},life,context,applied.undo,true),{days:before.days});
});

test('Verified original with no verified alternative never offers Apply',async()=>{
 const {plan,life,context}=specimen();
 const out=await simulateWalkLess(plan,life,context,async q=>{
  const index=(p:readonly [number,number])=>Math.round((p[0]+32)*100);
  return index(q.destination)===index(q.origin)+1?{metres:1000,seconds:300,source:'perth'}:null;
 },new AbortController().signal);
 assert.deepEqual(out,{status:'unavailable',reason:'coverage'});
});

function longDay(count=12){
 const {plan,life,context}=specimen();
 const clock=(m:number)=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
 plan.days[0].items=Array.from({length:count},(_,i)=>item('stop-'+i,clock(300+18*i)+'–'+clock(308+18*i),i));
 // Deliberately place the most obvious candidates at the end of the day.
 const j=count-4;
 [plan.days[0].items[j].place,plan.days[0].items[j+1].place]=[plan.days[0].items[j+1].place,plan.days[0].items[j].place];
 plan.days[0].items[1].category='Accommodation';
 plan.days[0].items[2].title='Prepaid reservation';
 plan.days[0].items[3].category='Airport';
 return {plan,life,context:{...context,movableIds:plan.days[0].items.map(i=>i.id),lockedIds:[plan.days[0].items[4].id]}};
}

const ordinal=(point:readonly [number,number])=>Math.round((point[0]+32)*100);

test('Long days check only bounded real-route windows and keep lodging, bookings, dates, and unchanged stops intact',async()=>{
 for(const count of [9,12,60]){
  const {plan,life,context}=longDay(count);
  const before=structuredClone(plan);
  const queries:string[]=[];
  const out=await simulateWalkLess(plan,life,context,async q=>{
   const a=ordinal(q.origin),b=ordinal(q.destination);queries.push(a+':'+b);
   return {metres:Math.abs(a-b)*400,seconds:Math.abs(a-b)*60,source:'regional-network',paths:[[q.origin,q.destination]]};
  },new AbortController().signal);
  assert.equal(out.status,'ready');
  if(out.status!=='ready')continue;
  assert.ok(queries.length<=12);
  assert.equal(new Set(queries).size,queries.length);
  assert.deepEqual(out.segment,{from:count-5,to:count-2});
  assert.equal(out.original.metres,2000);
  assert.equal(out.proposed.metres,1200);
  assert.equal(out.proposed.paths?.length,3);
  assert.deepEqual(plan,before);
  assert.equal(confirmWalkLess(plan,life,context,out,false),null);
  const applied=confirmWalkLess(plan,life,context,out,true);
  assert.ok(applied);
  assert.deepEqual(applied.days[0].items.filter((_,i)=>i!==count-4&&i!==count-3),
    before.days[0].items.filter((_,i)=>i!==count-4&&i!==count-3));
  assert.deepEqual(applied.days[0].items.map(i=>i.time),before.days[0].items.map(i=>i.time));
  assert.deepEqual(applied.days[1],before.days[1]);
  assert.deepEqual(undoWalkLess({...plan,days:applied.days},life,context,applied.undo,true),{days:before.days});
 }
});

test('Long days never save geometry-only gains, same-day slot overruns or missing verified routes',async()=>{
 const {plan,life,context}=longDay(),signal=new AbortController().signal;
 const check=async (road:(a:number,b:number)=>number|null,seconds=120)=>simulateWalkLess(plan,life,context,async q=>{
  const metres=road(ordinal(q.origin),ordinal(q.destination));
  return metres===null?null:{metres,seconds,source:'perth'};
 },signal);
 const geometryOnly=await check(()=>500);
 assert.equal(geometryOnly.status,'unchanged');
 const overrun=await check((a,b)=>Math.abs(a-b)*400,601);
 assert.equal(overrun.status,'unchanged');
 if(overrun.status==='unchanged')assert.equal(overrun.reason,'original-time-conflict');
 const gap=await check(()=>null);
 assert.deepEqual(gap,{status:'unavailable',reason:'coverage'});
});
