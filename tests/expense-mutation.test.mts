import test from 'node:test';
import assert from 'node:assert/strict';
import {reviseExpense} from '../src/utils/expenseMutation.ts';
import {emptyTrip,type Expense} from '../src/utils/tripPlan.ts';

const a:Expense={id:'receipt',name:'Lunch',amount:1200,day:'2026-12-22',category:'Food',currency:'AUD',itineraryId:'trip-one'};
const another:Expense={...a,id:'other',itineraryId:'trip-two'};
test('a reviewed receipt can be updated or deleted without affecting another trip',()=>{
 const ledger={...emptyTrip(),expenses:[a,another]};
 const updated={...a,amount:1500};
 assert.deepEqual(reviseExpense(ledger,{...a},updated)?.expenses,[updated,another]);
 assert.deepEqual(reviseExpense(ledger,{...a},null)?.expenses,[another]);
 assert.deepEqual(ledger.expenses,[a,another]);
});
test('a changed, moved, removed or duplicate receipt cannot be overwritten by a stale editor',()=>{
 const next={...a,amount:500};
 for(const expenses of [[{...a,amount:2000},another],[{...a,itineraryId:'trip-two'},another],[{...a,day:'2026-12-21'},another],[another],[a,a,another]]){
  const ledger={...emptyTrip(),expenses};
  assert.equal(reviseExpense(ledger,a,next),null);
  assert.equal(reviseExpense(ledger,a,null),null);
 }
 assert.equal(reviseExpense({...emptyTrip(),expenses:[a]},a,another),null);
});
