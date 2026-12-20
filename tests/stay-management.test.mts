import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveStayDayAnchors,addStayRouteStops} from '../src/utils/stayRouting.ts';
import {readTripStays,saveTripStays,exportTripStays,reviewTripStaysImport,stayCostEstimate} from '../src/utils/stayStorage.ts';
import type {StayDraft} from '../src/utils/stayDraft.ts';
const hotel=(id:string,checkIn:string,checkOut:string,lat=-31.95):StayDraft=>({id,name:id,checkIn,checkOut,point:{name:id,latitude:lat,longitude:115.86,confirmation:'user-confirmed'},estimate:{kind:'estimate',amountMinor:10000,currency:'AUD',basis:'night'}});
const a=hotel('A','2030-01-01','2030-01-03'),b=hotel('B','2030-01-03','2030-01-05',-31.96);
const storage=()=>{const map=new Map<string,string>();return {getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);},map};};
test('check-in, normal day, hotel transfer, checkout, empty day and opt-out',()=>{
 for(const [date,start,end] of [['2030-01-01',null,'A'],['2030-01-02','A','A'],['2030-01-03','A','B'],['2030-01-05','B',null],['2030-01-06',null,null]]){
  const result=resolveStayDayAnchors([a,b],date!);assert.equal(result.start?.stayId??null,start);assert.equal(result.return?.stayId??null,end);assert.equal(result.needsChoice,false);
 }
 assert.equal(resolveStayDayAnchors([a,b],'2030-01-02',{start:null,return:null}).start,null);
});
test('ambiguous overlapping dates require selection; unconfirmed location is not routed',()=>{
 const other={...b,checkIn:'2030-01-02',point:null};const unresolved=resolveStayDayAnchors([a,other],'2030-01-02');
 assert.equal(unresolved.needsChoice,true);assert.equal(unresolved.return,null);
 assert.equal(resolveStayDayAnchors([a,other],'2030-01-02',{return:'A'}).return?.stayId,'A');
 assert.equal(resolveStayDayAnchors([other],'2030-01-03').start,null);
});
test('real route input preserves activity gaps, locks endpoints and does not insert into activity order',()=>{
 const route=addStayRouteStops([{id:'x',index:0,point:[-31.94,115.85],title:'X'},{id:'z',index:2,point:[-31.93,115.85],title:'Z'}],3,resolveStayDayAnchors([a,b],'2030-01-03'));
 assert.equal(route.totalStops,5);assert.deepEqual(route.stops.map(s=>s.index),[0,1,3,4]);assert.equal(route.stops[0].locked,true);assert.equal(route.stops.at(-1)?.locked,true);assert.deepEqual(route.stops.filter(s=>!route.hotelIds.has(s.id)).map(s=>s.id),['x','z']);
});
test('sidecar backup, scope, overlap and stale revision protection leave unrelated trip and expenses untouched',()=>{
 const s=storage();s.setItem('trip','old v1');s.setItem('expenses','actual');
 const first=saveTripStays(s,'trip1',[a,b],{expectedRevision:null});assert.ok(first.ok);
 assert.deepEqual(readTripStays(s,'trip1'),first);assert.equal(s.getItem('trip'),'old v1');assert.equal(s.getItem('expenses'),'actual');
 assert.deepEqual(readTripStays(s,'trip2'),{ok:true,stays:[],dayChoices:{},revision:null});
 assert.deepEqual(saveTripStays(s,'trip1',[a],{expectedRevision:null}),{ok:false,reason:'conflict'});
 assert.deepEqual(saveTripStays(s,'trip1',[a,{...b,checkIn:'2030-01-02'}]),{ok:false,reason:'overlap'});
 const backup=exportTripStays(s,'trip1');assert.ok(backup.ok);assert.ok(reviewTripStaysImport(backup.text,'trip1').ok);assert.deepEqual(reviewTripStaysImport(backup.text,'trip2'),{ok:false,reason:'trip-mismatch'});
 assert.deepEqual(stayCostEstimate(a),{nights:2,totalMinor:20000,currency:'AUD'});
 const key=[...s.map.keys()].find(k=>k.includes('wander.trip.stays'))!;s.setItem(key,'bad JSON');assert.deepEqual(saveTripStays(s,'trip1',[a]),{ok:false,reason:'invalid'});assert.equal(s.getItem(key),'bad JSON');
});
