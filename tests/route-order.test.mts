import test from 'node:test';
import assert from 'node:assert/strict';
import {compareStopOrder,orderCandidate,type OrderStop} from '../src/utils/routeOrder.ts';

const stop=(index:number,lat:number,time='Morning',locked=false):OrderStop=>({id:String(index),index,title:String(index),time,locked,point:[lat,139]});
const day=[stop(0,35.6,'09:00'),stop(1,35.66),stop(2,35.61),stop(3,35.67,'12:00')];
test('only adjacent, same-slot flexible stops can move; fixed/visited, missing pins and start are preserved',()=>{
 assert.deepEqual(orderCandidate(day)?.map(x=>x.id),['0','2','1','3']);
 assert.equal(orderCandidate(day.map(s=>s.index===2?{...s,locked:true}:s)),null);
 assert.equal(orderCandidate(day.map(s=>s.index===2?{...s,time:'Afternoon'}:s)),null);
 assert.equal(orderCandidate(day.filter(s=>s.index!==2)),null);
});
test('suggests only with complete, faster network results; never falls back to direct distance',async()=>{
 const candidate=orderCandidate(day)!;
 const good=async(a:OrderStop,b:OrderStop)=>Math.round(Math.abs(a.point[0]-b.point[0])*36000)+30;
 const saved=await compareStopOrder(day,candidate,good);
 assert.equal(saved.status,'improvement');
 assert.deepEqual(await compareStopOrder(day,candidate,async()=>900),{status:'no_improvement'});
 assert.deepEqual(await compareStopOrder(day,candidate,async(a,b)=>a.id==='0'&&b.id==='2'?null:good(a,b)),{status:'unavailable'});
});
