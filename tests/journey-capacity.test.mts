import test from 'node:test';
import assert from 'node:assert/strict';
import {activeJourneyCount,journeyDatesPassed,journeyStatus,assertJourneyCanBecomeActive} from '../src/utils/journeyCapacity.ts';
import {buildStarterItinerary,saveItinerary,updateItinerary,itineraryKey,type SavedItinerary} from '../src/utils/pipItinerary.ts';

const now=new Date('2027-01-19T16:00:00Z');
function store(){
 const data=new Map<string,string>();
 return {getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value);}};
}
function plan(id:string,startDate:string,days=1,destination='Perth, Australia'):SavedItinerary{
 return {...buildStarterItinerary({destination,startDate,days,currency:'AUD',budget:0}),id};
}
test('the final travel day remains active until midnight in the destination',()=>{
 const s=store(),past=plan('past','2027-01-18',2),today=plan('today','2027-01-20'),future=plan('future','2027-01-27');
 assert.equal(journeyDatesPassed(past,s,new Date(now.getTime()-1)),false);
 assert.equal(journeyDatesPassed(past,s,now),true);
 assert.equal(journeyStatus(past,'traveling',s,now),'past');
 assert.equal(journeyStatus(today,'planning',s,now),'active');
 assert.equal(journeyStatus(future,'finished',s,now),'archived');
 assert.equal(activeJourneyCount([past,today,future],s,now),2);
});
test('an unknown legacy timezone waits until even UTC-12 has passed the last travel day',()=>{
 const legacy=plan('legacy','2027-01-19',1,'Uncatalogued mountain town');
 assert.equal(journeyDatesPassed(legacy,store(),new Date('2027-01-20T11:59:59Z')),false);
 assert.equal(journeyDatesPassed(legacy,store(),new Date('2027-01-20T12:00:00Z')),true);
});
test('a past trip cannot be redated into a fourth active slot; editing an existing active trip is allowed',()=>{
 const s=store(),past=plan('past','2027-01-18'),future=[plan('a','2027-01-21'),plan('b','2027-01-22'),plan('c','2027-01-23')];
 const plans=[past,...future],next={...past,startDate:'2027-01-30'};
 assert.throws(()=>assertJourneyCanBecomeActive(past,next,plans,s,now),/3 active trips/);
 assert.doesNotThrow(()=>assertJourneyCanBecomeActive(future[0],{...future[0],startDate:'2027-02-01'},plans,s,now));
 assert.doesNotThrow(()=>assertJourneyCanBecomeActive(past,next,plans.slice(0,3),s,now));
});
test('creation and date edits enforce capacity without replacing stored history',()=>{
 const s=store(),past=plan('past','2020-01-01'),future=[plan('a','2098-01-21'),plan('b','2098-01-22'),plan('c','2098-01-23')];
 s.setItem(itineraryKey,JSON.stringify([past,...future]));
 const before=s.getItem(itineraryKey);
 assert.throws(()=>saveItinerary(s,plan('new','2098-02-01')),/3 active trips/);
 assert.throws(()=>updateItinerary(s,past.id,{startDate:'2098-02-01'}),/3 active trips/);
 assert.equal(s.getItem(itineraryKey),before);
});
