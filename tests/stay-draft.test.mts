import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateStayDrafts,resolveStayDayEndpoint} from '../src/utils/stayDraft.ts';

const first={id:'first',name:'Harbour stay',checkIn:'2027-03-03',checkOut:'2027-03-05',
 point:{name:'Harbour entrance',latitude:-37.8,longitude:144.9,confirmation:'user-confirmed'},
 estimate:{kind:'estimate',amountMinor:24999,currency:'AUD'}};
const second={...first,id:'second',name:'Garden stay',checkIn:'2027-03-05',checkOut:'2027-03-07'};
test('multi-stay draft preserves explicit estimates and unknown fields without historical payment metadata',()=>{
 assert.deepEqual(validateStayDrafts(undefined),{ok:true,stays:[]});
 const input=[{...first,estimate:{...first.estimate,paid:true},reservationCode:'not-copied'}, {id:'unknown',name:'  Area only  '}] as const;
 assert.deepEqual(validateStayDrafts(input),{ok:true,stays:[first,{id:'unknown',name:'Area only',checkIn:null,checkOut:null,point:null,estimate:null}]});
 assert.equal(input[0].reservationCode,'not-copied');
});
test('rejects invalid or non-chronological local dates, duplicate IDs, unconfirmed pins and actual receipts',()=>{
 for(const invalid of [
  {...first,checkIn:'2027-02-30'}, {...first,checkOut:first.checkIn},{...first,checkOut:'2027-03-02'},
  {...first,point:{...first.point,confirmation:'provider-suggested'}}, {...first,point:{...first.point,latitude:91}},
  {...first,estimate:{...first.estimate,amountMinor:1.25}}, {...first,estimate:{...first.estimate,currency:'XYZ'}}, {...first,estimate:{...first.estimate,kind:'actual'}},
 ]) assert.equal(validateStayDrafts([invalid]).ok,false);
 assert.deepEqual(validateStayDrafts([first,first]),{ok:false,row:1,reason:'identity'});
});
test('only an explicitly selected confirmed stay supplies an eligible start or return',()=>{
 const rows=[first,second];
 const start={stayId:first.id,date:'2027-03-05',direction:'start'} as const;
 assert.deepEqual(resolveStayDayEndpoint(rows,start),{stayId:first.id,name:first.point.name,point:[-37.8,144.9]});
 assert.equal(resolveStayDayEndpoint(rows,{...start,direction:'return'}),null);
 assert.equal(resolveStayDayEndpoint(rows,{...start,stayId:second.id,direction:'return'})?.stayId,second.id);
 assert.equal(resolveStayDayEndpoint(rows,{...start,stayId:second.id}),null);
 assert.equal(resolveStayDayEndpoint(rows,null),null);
 assert.equal(resolveStayDayEndpoint([{...first,point:null}],start),null);
 assert.equal(resolveStayDayEndpoint([{...first,checkOut:null}],start),null);
});

test('explicit accommodation search city survives save, JSON round trip and edit without changing the lodging pin or cost',()=>{
 const searchScope={name:'Heidelberg, Baden-Württemberg, Germany',country:'DE',lat:49.409,lng:8.694};
 const original={...first,searchScope};
 const saved=validateStayDrafts([original]);
 assert.ok(saved.ok);
 const restored=validateStayDrafts(JSON.parse(JSON.stringify(saved.stays)));
 assert.ok(restored.ok);
 assert.deepEqual(restored.stays[0],original);
 assert.deepEqual(validateStayDrafts([{...restored.stays[0],notes:'Edited notes'}]),{ok:true,stays:[{...original,notes:'Edited notes'}]});
 assert.equal(validateStayDrafts([{...original,searchScope:{...searchScope,country:'AU'}}]).ok,false);
});
