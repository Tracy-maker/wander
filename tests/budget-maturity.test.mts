import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildBudgetAllocation,validateBudgetAllocation,defaultWeights,budgetCategories} from '../src/utils/budgetAllocation.ts';
import {buildStarterItinerary,saveItinerary} from '../src/utils/pipItinerary.ts';
import {toPortableTrip} from '../src/utils/portableTrip.ts';
const plan=buildStarterItinerary({destination:'Sydney, Australia',startDate:'2027-01-12',days:3,currency:'AUD',budget:500,budgetAllocation:{mode:'money-saver'}});
const data={...plan,days:plan.days.map((d,i)=>({...d,items:i===1?[{id:'beach',title:'Beach',category:'Sightseeing',time:'10:00',estimate:0},{id:'meal',title:'Seafood',category:'Food',time:'12:00',estimate:null},{id:'museum',title:'Museum',category:'Museum',time:'14:00',estimate:25},{id:'event',title:'Local Event',category:'Event',time:'18:00',estimate:null}]:[]}))};
test('Sydney budget targets conserve every cent, unknown prices do not become zero, and daily allocations are not uniform',()=>{
 const result=buildBudgetAllocation(data);
 assert.equal(result.categories.reduce((n,r)=>n+r.target,0),50000);
 assert.equal(result.days.reduce((n,r)=>n+r.allocation,0),50000);
 assert.notEqual(result.days[1].allocation,result.days[2].allocation);
 assert.equal(result.categories.find(c=>c.category==='Attractions')?.known,2500);
 assert.equal(result.categories.find(c=>c.category==='Food & Drinks')?.unknown,1);
 assert.equal(result.categories.find(c=>c.category==='Events & Activities')?.unknown,1);
 const balanced=buildBudgetAllocation(data,[],[],{mode:'balanced'});
 assert.ok(result.categories.find(c=>c.category==='Emergency Reserve')!.target>balanced.categories.find(c=>c.category==='Emergency Reserve')!.target);
});
test('overspend is independent from estimates and does not duplicate IDs, foreign or future or other trip entries',()=>{
 const e={id:'a',name:'Meal',category:'Food' as const,day:'2027-01-12',currency:'AUD',amount:51000,itineraryId:'trip'};
 const result=buildBudgetAllocation(data,[e,e,{...e,id:'b',currency:'JPY'},{...e,id:'c',itineraryId:'other'},{...e,id:'d',day:'2027-01-15'}],[],undefined,'2027-01-13','trip');
 assert.equal(result.spent,51000);assert.equal(result.balance,-1000);assert.equal(result.foreignCount,1);
});
test('custom allocation validation and portable snapshot preserve explicit preference only',()=>{
 assert.equal(validateBudgetAllocation({mode:'custom',weights:{}}),undefined);
 const weights={...defaultWeights,Accommodation:100};
 assert.equal(validateBudgetAllocation({mode:'custom',weights}),undefined);
 const map=new Map<string,string>();const storage={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);}};
 const saved=saveItinerary(storage,data);
 assert.deepEqual(toPortableTrip(saved).budgetAllocation,{mode:'money-saver'});
 const custom=Object.fromEntries(budgetCategories.map(c=>[c,c==='Other'?100:0])) as typeof defaultWeights;
 const result=buildBudgetAllocation(data,[],[],{mode:'custom',weights:custom});
 assert.equal(result.categories.at(-1)?.target,50000);
});
