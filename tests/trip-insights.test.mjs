import test from 'node:test';
import assert from 'node:assert/strict';
import {availableMonths,insightCurrencies,spendingInsights,tripHistory,tripReportSpending,tripReportSpendingText} from '../src/utils/tripInsights.ts';
import {
 finishTrip,normalizeTripLifecycle,setStopVisited,setTripDayReviewed,startOrReopenTrip,
} from '../src/utils/tripLifecycle.mjs';

const osaka={id:'osaka',name:'Osaka weekend',destination:'Osaka',currency:'JPY',budget:10000};
const paris={id:'paris',name:'Paris weekend',destination:'Paris',currency:'EUR',budget:100.3};
const melbourne={id:'melbourne',name:'Melbourne stay',destination:'Melbourne',currency:'AUD',budget:200};
const dates=['2026-01-03','2026-01-04'];
const expense=(id,amount,currency,day,category='Food',itineraryId)=>({id,name:id,amount,currency,day,category,itineraryId});

test('history only credits explicitly finished trips and separates existing confirmed stops from visits removed from the plan',()=>{
 let life=startOrReopenTrip(normalizeTripLifecycle(null));
 life=setStopVisited(life,{id:'park',title:'Park',date:dates[0]},true);
 life=setStopVisited(life,{id:'removed',title:'Previously planned',date:dates[0]},true);
 life=setTripDayReviewed(life,dates[0],true);
 life=setTripDayReviewed(life,'2025-12-20',true);
 const finished=finishTrip(life,dates[1],dates,['park','museum']);
 const history=tripHistory([osaka,paris,melbourne],new Map([[osaka.id,finished],[paris.id,life]]));
 assert.deepEqual([history.saved,history.traveling,history.planning,history.archived.length],[3,1,1,1]);
 assert.deepEqual([history.plannedStops,history.confirmedStops,history.visits,history.days,history.reviewed],[2,1,2,2,1]);
 assert.equal(history.archived[0].id,osaka.id);
 assert.equal(tripHistory([osaka],new Map([[osaka.id,startOrReopenTrip(finished)]])).archived.length,0);
 assert.deepEqual(tripHistory([],new Map()).archived,[]);
});

test('cross-trip comparison isolates original currencies, excludes unlinked and orphan records, and only reports a balance when both figures exist',()=>{
 const plans=[osaka,paris,melbourne,{id:'tokyo',name:'Tokyo',destination:'Tokyo',currency:'JPY',budget:500}];
 const entries=[
  expense('jpy-linked',10200,'JPY','2026-01-03','Tickets','osaka'),
  expense('usd-linked',12500,'AUD','2026-01-03','Food','osaka'),
  expense('unlinked',700,'JPY','2026-01-03'),
  expense('deleted-plan',900,'JPY','2026-01-03','Food','no-longer-saved'),
  expense('invalid',50,'OOO','2026-01-03'),
 ];
 assert.deepEqual(insightCurrencies(plans,entries),['AUD','EUR','JPY']);
 const yen=spendingInsights(plans,entries,'JPY','2026-01');
 assert.deepEqual(yen.comparison.map(row=>[row.id,row.budget,row.spent,row.balance]),[
  ['osaka',10000,10200,-200],['tokyo',500,undefined,undefined],
 ]);
 const aud=spendingInsights(plans,entries,'AUD','2026-01');
 assert.deepEqual(aud.comparison.map(row=>[row.id,row.budget,row.spent,row.balance]),[
  ['melbourne',20000,undefined,undefined],['osaka',undefined,12500,undefined],
 ]);
 assert.equal(spendingInsights(plans,entries,'EUR','').comparison[0].budget,10030);
 assert.equal(yen.months.at(-1).amount,11800);
});

test('the trend spans six calendar months, preserving no-entry months and separating a filtered trend from overall category breakdown',()=>{
 const entries=[
  expense('december',1000,'AUD','2025-12-01','Food'),
  expense('january-food',1500,'AUD','2026-01-03','Food'),
  expense('january-tickets',3200,'AUD','2026-01-03','Tickets'),
  expense('march',20000,'AUD','2026-03-15','Other'),
  expense('foreign',999,'JPY','2026-01-03','Food'),
  expense('bad-date',999,'AUD','2026-02-30','Food'),
 ];
 assert.deepEqual(availableMonths(entries,'AUD'),['2026-03','2026-01','2025-12']);
 const {months,categories}=spendingInsights([],entries,'AUD','2026-01','Food');
 assert.deepEqual(months.map(row=>[row.month,row.amount]),[
  ['2025-08',0],['2025-09',0],['2025-10',0],['2025-11',0],['2025-12',1000],['2026-01',1500],
 ]);
 assert.deepEqual(categories,[['Tickets',3200],['Food',1500]]);
 assert.deepEqual(spendingInsights([],entries,'AUD','2026-13').months,[]);
});


test('archive report totals only linked expenses, keeps currencies separate, and reports missing amounts truthfully',()=>{
 const plan={...osaka,id:'test-archive',currency:'JPY',budget:400};
 const entry=(id,amount,currency,category,itineraryId='test-archive')=>({id,amount,currency,category,itineraryId,day:'2026-11-01'});
 const rows=[entry('1',300,'JPY','Food'),entry('2',200,'JPY','Food'),entry('3',355,'AUD','Tickets'),entry('4',900,'JPY','Food','OTHER'),entry('5',800,'JPY','Food',''),entry('6',-1,'JPY','Food')];
 const report=tripReportSpending(plan,rows);
 assert.deepEqual(report.budget,{currency:'JPY',planned:400,recorded:500,balance:-100});
 assert.deepEqual(report.currencies.map(row=>[row.currency,row.total,row.categories]),[['AUD',355,[['Tickets',355]]],['JPY',500,[['Food',500]]]]);
 assert.match(tripReportSpendingText(report),/Over budget in JPY: .*100 JPY/);
 assert.doesNotMatch(tripReportSpendingText(report),/900 JPY|800 JPY/);
 assert.deepEqual(tripReportSpending(plan,[]),{budget:{currency:'JPY',planned:400},currencies:[]});
 assert.deepEqual(tripReportSpending({...plan,budget:0},[]),{currencies:[]});
});

test('archive daily spending uses actual payment dates and separates currencies, including advance purchases',()=>{
 const plan={...osaka,id:'daily'};
 const report=tripReportSpending(plan,[
  expense('late',245,'JPY','2026-01-04','Tickets','daily'),
  expense('advance',100,'JPY','2025-12-30','Tickets','daily'),
  expense('advance-aud',1550,'AUD','2025-12-30','Food','daily'),
  expense('same-currency-day',200,'JPY','2025-12-30','Food','daily'),
  expense('unlinked',200,'JPY','2026-01-05'),
  expense('invalid',200,'JPY','2026-02-30','Food','daily'),
 ]);
 assert.deepEqual(report.currencies.map(row=>[row.currency,row.days]),[
  ['AUD',[['2025-12-30',1550]]],['JPY',[['2025-12-30',300],['2026-01-04',245]]],
 ]);
 const exported=tripReportSpendingText(report);
 assert.match(exported,/2025-12-30: .*15\.50 AUD/);
 assert.match(exported,/2025-12-30: .*300 JPY/);
 assert.doesNotMatch(exported,/2026-01-03|2026-01-05|2026-02-30/);
});

test('mixed currency reporting never labels the same-currency difference as the entire trip balance',()=>{
 const plan={...melbourne,id:'mixed',budget:100};
 const rows=[
  expense('aud',8000,'AUD',dates[0],'Food','mixed'),
  expense('yen',5000,'JPY',dates[0],'Tickets','mixed'),
 ];
 const text=tripReportSpendingText(tripReportSpending(plan,rows));
 assert.match(text,/Difference before other currencies: .*20\.00 AUD/);
 assert.match(text,/not a total trip balance/);
 assert.doesNotMatch(text,/Remaining|Over budget/);
 const over=tripReportSpendingText(tripReportSpending(plan,[...rows,expense('extra',3000,'AUD',dates[1],'Food','mixed')]));
 assert.match(over,/Over budget in AUD: .*10\.00 AUD/);
});
