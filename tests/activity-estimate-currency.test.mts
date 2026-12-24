import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildStarterItinerary,validateEditableItinerary,itineraryTotals} from '../src/utils/pipItinerary.ts';
import {buildBudgetAllocation,budgetPlanningForecast} from '../src/utils/budgetAllocation.ts';
import {buildOfflineTrip} from '../src/utils/offlineItinerary.ts';
import {sameCurrencyActivityEstimate} from '../src/utils/activityEstimate.ts';
import type {StayDraft} from '../src/utils/stayDraft.ts';
const starter=buildStarterItinerary({destination:'Tokyo, Japan',startDate:'2027-01-01',days:2,currency:'AUD',budget:500});
const item=(id:string,title:string,category:string,estimate:number|null,optionalUnpaidEstimateCurrency?:string)=>({id,title,category,estimate,time:'',...(optionalUnpaidEstimateCurrency?{optionalUnpaidEstimateCurrency}:{})});
const data=validateEditableItinerary({...starter,days:[{...starter.days[0],items:[item('foreign','Imported ticket','Tickets',2000,'JPY'),item('local','Meal','Food',10),item('free','Free park','Sightseeing',0),item('unknown','Unpriced meal','Food',null)]},starter.days[1]]});
test('an imported unlike-currency estimate stays unchanged and is excluded from comparable totals',()=>{
 assert.equal(data.days[0].items[0].optionalUnpaidEstimateCurrency,'JPY');
 assert.equal(data.days[0].items[0].estimate,2000);
 const before=JSON.stringify(data);
 assert.deepEqual(itineraryTotals(data),{estimated:10,unknown:2,foreign:1,remaining:490});
 const result=buildBudgetAllocation(data);
 assert.equal(result.days[0].known,1000);
 assert.equal(result.days[0].unknown,2);
 assert.equal(result.foreignEstimateCount,1);
 assert.equal(result.categories.find(row=>row.category==='Attractions')?.unknown,1);
 assert.equal(result.categories.find(row=>row.category==='Attractions')?.known,0);
 assert.match(buildOfflineTrip(data).html,/Estimated cost: JPY 2,000 · Original estimate; not included in the trip-currency total/);
 assert.equal(JSON.stringify(data),before);
});
test('zero estimate and same-currency optional estimate remain comparable',()=>{
 assert.equal(sameCurrencyActivityEstimate(item('zero','Free','Food',0),'AUD'),0);
 assert.equal(sameCurrencyActivityEstimate(item('optional','Museum','Attractions',10,'AUD'),'AUD'),10);
});
test('structured lodging is not duplicated with accommodation activity estimate',()=>{
 const p=validateEditableItinerary({...data,days:[{...data.days[0],items:[...data.days[0].items,item('hotel','Hotel','Accommodation',90)]},data.days[1]]});
 const stay:StayDraft={id:'stay-one',name:'Hotel',checkIn:'2027-01-01',checkOut:'2027-01-02',point:null,estimate:{kind:'estimate',currency:'AUD',amountMinor:9000,basis:'night'}};
 const result=buildBudgetAllocation(p,[],[stay]);
 assert.equal(result.categories.find(row=>row.category==='Accommodation')?.known,9000);
 assert.equal(result.days[0].known,1000);
 assert.deepEqual(budgetPlanningForecast(p,[stay]).rows,[{currency:'AUD',total:10000}]);
 const unavailable=budgetPlanningForecast(p,null);
 assert.equal(unavailable.staysUnavailable,true);
 assert.equal(unavailable.partial,true);
 assert.deepEqual(unavailable.rows,[{currency:'AUD',total:1000}]);
 assert.equal(buildBudgetAllocation(p,[],null).categories[0].known,0);
 assert.equal(buildBudgetAllocation(p,[],null).categories[0].unknown,1);
 // An explicitly empty stay collection uses legacy lodging activities instead.
 assert.deepEqual(budgetPlanningForecast(p,[]).rows,[{currency:'AUD',total:10000}]);
});
