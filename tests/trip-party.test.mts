import test from 'node:test';
import assert from 'node:assert/strict';
import {buildStarterItinerary,itineraryKey,readItineraries,saveItinerary,updateItinerary,validateItinerary} from '../src/utils/pipItinerary.mjs';
import {perPersonBudget,tripTravelerCount} from '../src/utils/tripParty.ts';
import {toPortableTrip} from '../src/utils/portableTrip.mjs';

const legacy={id:'old',destination:'Rome',name:'Old trip',startDate:'2027-05-20',days:[{items:[]}],currency:'EUR',budget:500};
function local(){
 const data=new Map([[itineraryKey,JSON.stringify([legacy])]]);
 return {getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value);}};
}

test('optional traveler count is stored for a group only; editing it does not change budgets or other trips',()=>{
 const storage=local();
 assert.equal(tripTravelerCount(readItineraries(storage)[0].travelerCount),1);
 const before=readItineraries(storage)[0];
 const plan=saveItinerary(storage,buildStarterItinerary({destination:'Dalian',startDate:'2027-05-28',days:2,budget:1000,currency:'CNY',travelerCount:3}));
 assert.equal(plan.travelerCount,3);
 assert.equal(plan.budget,1000);
 assert.equal(toPortableTrip(plan).travelerCount,3);
 assert.equal(updateItinerary(storage,plan.id,{travelerCount:4}).travelerCount,4);
 const solo=updateItinerary(storage,plan.id,{travelerCount:1});
 assert.equal(solo.budget,1000);
 assert.equal(solo.travelerCount,undefined);
 assert.deepEqual(readItineraries(storage)[1],before);
 assert.deepEqual(JSON.parse(storage.getItem(itineraryKey)!)[1],legacy);
});

test('per-person figure uses matching currency precision and does not represent a payment',()=>{
 assert.equal(perPersonBudget({currency:'CNY',budget:1000,travelerCount:3},'en-US'),'CNY 333.33');
 assert.equal(perPersonBudget({currency:'JPY',budget:1000,travelerCount:3},'en-US'),'JPY 333');
 assert.equal(perPersonBudget({currency:'KWD',budget:1,travelerCount:3},'en-US'),'KWD 0.333');
 assert.equal(perPersonBudget({currency:'AUD',budget:0,travelerCount:3},'en-US'),null);
 assert.equal(perPersonBudget({currency:'AUD',budget:100},'en-US'),null);
 for(const invalid of [0,-1,2.5,31,'3',Infinity]){
  assert.equal(tripTravelerCount(invalid),1);
 }
 const ai={...legacy,travelerCount:8,days:[{items:[{title:'Walk',time:'Morning'}]}]};
 assert.ok(!('travelerCount' in validateItinerary(ai)));
});
