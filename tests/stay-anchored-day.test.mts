import assert from 'node:assert/strict';
import test from 'node:test';
import {composeStayAnchoredDay} from '../src/utils/stayDraft.ts';

const date='2026-12-21';
const a={id:'first',name:'First stay',checkIn:'2026-12-19',checkOut:date,point:{name:'Hotel A',latitude:-37.81,longitude:144.96,confirmation:'user-confirmed'}};
const b={id:'second',name:'Second stay',checkIn:date,checkOut:'2026-12-22',point:{name:'Hotel B',latitude:-37.82,longitude:144.97,confirmation:'user-confirmed'}};
const visits=[{name:'Museum',point:[-37.8,144.97] as const},{name:'Park',point:[-37.82,144.95] as const}];
test('a transfer day composes explicit start and return stays without moving activities or writing inputs',()=>{
 const frozen=JSON.stringify([a,b,visits]);
 const day=composeStayAnchoredDay([a,b],date,visits,{startStayId:a.id,returnStayId:b.id});
 assert.deepEqual(day.ok&&day.points.map(x=>[x.name,x.role]),[['Hotel A','start-stay'],['Museum','activity'],['Park','activity'],['Hotel B','return-stay']]);
 assert.equal(JSON.stringify([a,b,visits]),frozen);
});
test('invalid endpoints fail closed and no anchor keeps the original day',()=>{
 const plain=composeStayAnchoredDay([a,b],date,visits);
 assert.deepEqual(plain.ok&&plain.points.map(x=>x.name),['Museum','Park']);
 assert.deepEqual(composeStayAnchoredDay([a,b],date,visits,{startStayId:b.id}),{ok:false,reason:'unconfirmed-stay'});
 assert.deepEqual(composeStayAnchoredDay([a,{...b,point:null}],date,visits,{returnStayId:b.id}),{ok:false,reason:'unconfirmed-stay'});
 assert.deepEqual(composeStayAnchoredDay([a,b],date,[{name:'No point',point:[NaN,0]}]),{ok:false,reason:'invalid-day'});
});
