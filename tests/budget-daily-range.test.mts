import test from 'node:test';
import assert from 'node:assert/strict';
import {dailyBudgetRange,projectedDailyRange} from '../src/utils/budgetDailyRange.ts';
import {budgetCategories} from '../src/utils/budgetAllocation.ts';
const row=(categoryTargets:number[],knownByCategory=budgetCategories.map(()=>0))=>({allocation:categoryTargets.reduce((a,b)=>a+b,0),categoryTargets,knownByCategory});
const quote={rates:{USD:1,JPY:150,AUD:1.5,EUR:0.9},updated:Date.UTC(2027,0,19),expires:Date.UTC(2027,0,20)};
test('spending guidance band excludes emergency reserve, uses essential targets and recorded estimates, never invents prices',()=>{
 const r=dailyBudgetRange(row([3000,6000,3000,2000,1000,1000,2000,2000]));
 assert.deepEqual(r,{core:12000,ceiling:18000,reserve:2000,shortfall:0});
 assert.deepEqual(projectedDailyRange(r,'JPY','AUD',quote),{core:120,ceiling:180,reserve:20});
 assert.deepEqual(projectedDailyRange({core:12000,ceiling:18000,reserve:2000},'AUD','JPY',quote),{core:12000,ceiling:18000,reserve:2000});
 assert.equal(projectedDailyRange(r,'JPY','ZZZ',quote),null);
 assert.equal(projectedDailyRange(r,'JPY','AUD',null),null);
});
test('known expense estimates can raise the lower planning bound; insufficient allocation is not inverted into an affordable range',()=>{
 const r=dailyBudgetRange(row([3000,6000,3000,2000,1000,1000,2000,2000],[5000,0,0,6000,0,0,0,0]));
 assert.equal(r.core,20000); assert.equal(r.ceiling,18000); assert.equal(r.shortfall,2000);
 assert.equal(dailyBudgetRange(row([0,0,0,0,0,0,5000,0])).ceiling,0);
});
