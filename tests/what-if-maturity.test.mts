import test from 'node:test';
import assert from 'node:assert/strict';
import {journeyChanges,savedEstimateLabel} from '../src/utils/whatIfPresentation.ts';
import {whatIfActualBudget} from '../src/utils/whatIfBudget.ts';
import type {EditableActivity,SavedItinerary} from '../src/utils/pipItinerary.ts';
import type {Expense} from '../src/utils/tripPlan.mjs';
const activity=(id:string):EditableActivity=>({id,title:id,time:'14:00–15:00',category:'Indoor',estimate:12});
test('journey counts are exclusive, including replacements, changed details and reorder',()=>{
 const a=activity('a'),b=activity('b'),c=activity('c'),d=activity('d');
 const changed=journeyChanges([a,b,c],[a,{...c,estimate:15},d]);
 assert.equal(changed.kept,1);
 assert.deepEqual([...changed.changed],['c']);
 assert.deepEqual([...changed.skipped],['b']);
 assert.deepEqual([...changed.added],['d']);
 assert.equal(journeyChanges([a,b,c],[a,c]).changed.size,0);
 assert.equal(journeyChanges([a,b,c],[c,b,a]).changed.size,2);
});
test('overspend is recorded in minor units for the correct trip, excludes future dates and other currencies, deduplicates',()=>{
 const plan={id:'sydney',budget:500,currency:'AUD'} satisfies Pick<SavedItinerary,'id'|'budget'|'currency'>;
 const receipt:Expense={id:'1',name:'Hotel',category:'Accommodation',itineraryId:'sydney',day:'2027-01-01',amount:60000,currency:'AUD'};
 const expenses=[receipt,receipt,{...receipt,id:'2',currency:'USD'},{...receipt,id:'3',itineraryId:'other'},{...receipt,id:'4',day:'2027-01-03'}];
 assert.deepEqual(whatIfActualBudget(plan,expenses,'2027-01-02'),{currency:'AUD',spentMinor:60000,remainingMinor:-10000,otherCurrencies:1,comparable:1});
 assert.equal(whatIfActualBudget({...plan,budget:0},expenses,'2027-01-02'),null);
 assert.deepEqual(whatIfActualBudget(plan,[{...receipt,currency:'USD'}],'2027-01-02'),{currency:'AUD',spentMinor:0,remainingMinor:50000,otherCurrencies:1,comparable:0});
});

test('What If estimate labels do not relabel explicitly different-currency amounts or treat missing prices as zero',()=>{
 const jpy={...activity('jpy'),estimate:3000,optionalUnpaidEstimateCurrency:'JPY'};
 const aud={...activity('aud'),estimate:60,optionalUnpaidEstimateCurrency:'AUD'};
 const unknown={...activity('unknown'),estimate:null};
 const free={...activity('free'),estimate:0};
 assert.match(savedEstimateLabel([jpy,aud,unknown,free],'AUD'),/AUD\s*60\.00.*1 unpriced.*1 different-currency estimate/);
 assert.match(savedEstimateLabel([jpy,unknown],'AUD'),/Not comparable.*1 unpriced.*1 different-currency estimate/);
 assert.match(savedEstimateLabel([free],'AUD'),/AUD\s*0\.00/);
 assert.equal(savedEstimateLabel([unknown],'AUD'),'Not recorded');
 assert.match(savedEstimateLabel([jpy],'JPY'),/JPY\s*3,000/);
 assert.equal(jpy.optionalUnpaidEstimateCurrency,'JPY');
});
