import {test} from 'node:test';
import assert from 'node:assert/strict';
import {findTripHandoffs,defaultDayPolicy,originalCurrencyTotals} from '../src/utils/tripHandoffPolicy.ts';
const osaka={id:'a',destination:'Osaka, Japan',startDate:'2026-12-14',endDate:'2026-12-15',localCurrency:'JPY'};
const dalian={id:'b',destination:'Dalian, China',startDate:'2026-12-15',endDate:'2026-12-17',localCurrency:'CNY'};
test('same day handoff preserves both local currencies, does not compare clock times',()=>{
 const [r]=findTripHandoffs(dalian,[osaka]);
 assert.deepEqual(r,{priorTripId:'a',destination:'Osaka, Japan',from:'2026-12-15',to:'2026-12-15',kind:'boundary',currencies:['JPY','CNY'],needsCurrencyConfirmation:true,currencyUnknown:false});
 assert.deepEqual(findTripHandoffs({...dalian,startDate:'2026-12-16'},[osaka]),[]);
 assert.deepEqual(findTripHandoffs(dalian,[dalian]),[]);
 assert.equal(findTripHandoffs({...dalian,localCurrency:'JPY'},[osaka])[0].needsCurrencyConfirmation,false);
 assert.equal(findTripHandoffs({...dalian,localCurrency:undefined},[osaka])[0].currencyUnknown,true);
 assert.equal(findTripHandoffs({...dalian,startDate:'2026-12-14'},[osaka])[0].kind,'overlap');
});
test('arrival day opts into one meal and sight for selected period only',()=>{
 for(const [arrivalPeriod,label] of [['morning','Breakfast'],['afternoon','Lunch'],['evening','Dinner']] as const){
  const r=defaultDayPolicy({arrivalDay:true,arrivalPeriod,planArrival:true});
  assert.equal(r.status,'ready');assert.equal(r.slots.length,2);
  assert.equal(r.slots[0].label,label);assert.equal(r.slots[1].kind,'sight');
  assert.ok(r.slots.every(s=>s.period===arrivalPeriod));
 }
 assert.deepEqual(defaultDayPolicy({arrivalDay:true,arrivalPeriod:'evening',planArrival:false}),{status:'free',slots:[]});
 assert.equal(defaultDayPolicy({arrivalDay:true,arrivalPeriod:'unknown',planArrival:true}).status,'clarify');
 assert.equal(defaultDayPolicy({arrivalDay:true,arrivalPeriod:'evening',planArrival:true,feasible:false}).status,'clarify');
 assert.equal(defaultDayPolicy({arrivalDay:true,arrivalPeriod:'morning'}).status,'clarify');
});
test('full day defaults to three meal/sight pairs, with optional preferences',()=>{
 const r=defaultDayPolicy({arrivalDay:false});
 assert.deepEqual(r.slots.map(s=>s.kind),['food','sight','food','sight','food','sight']);
 assert.equal(defaultDayPolicy({arrivalDay:false,preference:'food'}).slots.length,3);
 assert.equal(defaultDayPolicy({arrivalDay:true,arrivalPeriod:'afternoon',planArrival:true,preference:'sights'}).slots.length,1);
});
test('original minor amounts are separate and attributable to one trip',()=>{
 const day='2026-12-15';
 const rows=[{id:'meal-a',itineraryId:'a',day,currency:'JPY',minorAmount:3000},{id:'meal-b',itineraryId:'b',day,currency:'CNY',minorAmount:12000},{id:'airport',day,currency:'AUD',minorAmount:750}];
 assert.deepEqual(originalCurrencyTotals(rows,day),{JPY:3000,CNY:12000,AUD:750});
 assert.deepEqual(originalCurrencyTotals(rows,day,'b'),{CNY:12000});
 assert.deepEqual(originalCurrencyTotals(rows,day,'a'),{JPY:3000});
 assert.throws(()=>originalCurrencyTotals([...rows,rows[0]],day),/Duplicate/);
 assert.throws(()=>originalCurrencyTotals([{...rows[0],minorAmount:1.5}],day),/Invalid/);
});
