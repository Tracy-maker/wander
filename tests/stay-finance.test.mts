import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateStayDrafts,type StayDraft} from '../src/utils/stayDraft.ts';
import {duplicateStayPayment,eligibleStayPayments,linkStayPayment,summarizeStayFinance,stayFinanceReportText,unlinkStayPayment} from '../src/utils/stayFinance.ts';
import {minorUnits,type Expense} from '../src/utils/tripPlan.mjs';
const stay=(id:string,currency='AUD',amountMinor=10000):StayDraft=>({id,name:id,checkIn:'2026-10-01',checkOut:'2026-10-04',point:null,estimate:{kind:'estimate',currency,amountMinor,basis:'night'},address:'Private lodging address',notes:'Private booking notes'});
const paid=(id:string,amount=10000,currency='AUD',trip='trip'):Expense=>({id,name:'Hotel',amount,currency,itineraryId:trip,day:'2026-10-01',category:'Accommodation'});
const today='2026-10-10';
test('lodging estimates include nights, stay plan and actual ledger values remain separate',()=>{
 const original=[stay('Hotel A'),stay('Hotel B','JPY',5000)];const payment=paid('p1');
 const next=linkStayPayment(original,'Hotel A',payment,'trip',today)!;
 const report=summarizeStayFinance(next,[payment],'trip',today);
 assert.equal(original[0].paymentIds,undefined);assert.equal(report.rows[0].nights,3);
 assert.deepEqual(report.estimated,[{currency:'AUD',total:30000},{currency:'JPY',total:15000}]);
 assert.deepEqual(report.recorded,[{currency:'AUD',total:10000}]);
 assert.deepEqual(report.estimatedPending,[{currency:'AUD',total:20000},{currency:'JPY',total:15000}]);
 assert.deepEqual(payment,paid('p1'));
 const detached=unlinkStayPayment(next,'Hotel A','p1');
 assert.deepEqual(detached[0].paymentIds,[]);assert.equal(report.rows[0].payments[0].amount,10000);
});
test('one actual expense can link once only; other trips, non-lodging and future expenses rejected',()=>{
 const stays=[stay('A'),stay('B')];const payment=paid('p1');
 const linked=linkStayPayment(stays,'A',payment,'trip',today)!;
 assert.equal(linkStayPayment(linked,'B',payment,'trip',today),null);
 assert.equal(linkStayPayment(stays,'A',paid('another',2000,'AUD','different-trip'),'trip',today),null);
 assert.equal(linkStayPayment(stays,'A',{...paid('food'),category:'Food'},'trip',today),null);
 assert.equal(linkStayPayment(stays,'A',{...payment,day:'2026-10-11'},'trip',today),null);
 assert.deepEqual(eligibleStayPayments(linked,[payment,paid('new'),paid('foreign',100,'AUD','other')],'trip',today).map(row=>row.id),['new']);
 assert.equal(validateStayDrafts([linked[0],{...linked[1],paymentIds:['p1']}]).ok,false);
 assert.equal(validateStayDrafts([{...stay('A'),paymentIds:['p1','p1']}]).ok,false);
 assert.deepEqual(validateStayDrafts(linked),{ok:true,stays:linked});
});
test('different-currency actuals and missing links make outstanding estimate unknown; no guess or overwrite',()=>{
 const original=stay('A');const p=paid('p1',100,'JPY');
 const report=summarizeStayFinance([{...original,paymentIds:[p.id,'missing']}],[p],'trip',today);
 assert.equal(report.rows[0].estimatedPending,null);
 assert.deepEqual(report.rows[0].missingPaymentIds,['missing']);
 assert.deepEqual(report.rows[0].paid,[{currency:'JPY',total:100}]);
 assert.deepEqual(report.estimatedPending,[]);assert.equal(report.unknownPending,1);
 assert.equal(summarizeStayFinance([original],null,'trip',today).rows[0].estimatedPending,null);
});
test('a matching actual payment retry points to existing ledger entry rather than new record',()=>{
 const first=paid('a');assert.equal(duplicateStayPayment([first],{...first,id:'b',name:'  HOTEL '})?.id,'a');
 assert.equal(duplicateStayPayment([first],{...first,id:'b',amount:10001}),undefined);
 assert.equal(duplicateStayPayment([first],{...first,id:'b',itineraryId:'unrelated'}),undefined);
});
test('reports never expose lodging notes, address, map pin details or reference IDs',()=>{
 const item={...stay('Hotel A'),id:'private-stay-id',paymentIds:['private-payment-id']};
 const text=stayFinanceReportText(summarizeStayFinance([item],[paid('private-payment-id')],'trip',today));
 assert.match(text,/Hotel A/);assert.match(text,/3 nights/);assert.match(text,/Linked actual payments/);
 assert.doesNotMatch(text,/Private lodging address|Private booking notes|private-stay-id|private-payment-id/);
 assert.match(text,/not additional charges/);
});

test('nightly and total lodging estimates preserve exact minor units in AUD, JPY, USD, EUR and CNY',()=>{
 for(const currency of ['AUD','JPY','USD','EUR','CNY']){
  const amount=minorUnits(currency==='JPY'?'1025':'10.25',currency)!;
  assert.equal(amount,1025,currency);
  const payment=paid('p',25,currency);
  const nightly=linkStayPayment([stay('Hotel',currency,amount)],'Hotel',payment,'trip',today)!;
  const total=nightly.map(row=>({...row,estimate:{...row.estimate!,basis:'total' as const}}));
  const n=summarizeStayFinance(nightly,[payment],'trip',today);
  const t=summarizeStayFinance(total,[payment],'trip',today);
  assert.deepEqual(n.estimatedPending,[{currency,total:3050}]);
  assert.deepEqual(t.estimatedPending,[{currency,total:1000}]);
  assert.deepEqual(n.recorded,t.recorded);
  assert.deepEqual(n.recorded,[{currency,total:25}]);
 }
 assert.equal(minorUnits('1025.01','JPY'),null,'JPY has no decimal minor units');
 assert.equal(minorUnits('10.257','AUD'),null);
});
