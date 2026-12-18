import assert from 'node:assert/strict';
import test from 'node:test';
import {proposeVerifiedRain,rainReplacementSources} from '../src/utils/whatIfRainPlaces.ts';
import {confirmScenario,reviewScenario,undoScenario} from '../src/utils/whatIfReview.ts';
import {exactDestinationCity} from '../src/utils/itineraryDestination.ts';
import {itineraryKey,readItineraries,updateItinerary,type EditableActivity,type SavedItinerary} from '../src/utils/pipItinerary.ts';
import type {SavedPlace} from '../src/utils/tripPlan.ts';
import type {WalkLookup} from '../src/utils/walkLessSimulation.ts';

const city=exactDestinationCity('Perth, Australia')!;
const life={stage:'planning' as const,visits:[],reviewedDates:[]};
const context={dayId:'day1',localToday:'2026-12-19',movableIds:['outdoor','final'],lockedIds:['fixed']};
const fixed:EditableActivity={id:'fixed',title:'Fixed booking',time:'10:00–10:30',category:'Reservation',estimate:15,
 place:{id:'fixed',name:'Fixed booking',latitude:-31.950,longitude:115.862}};
const outdoor:EditableActivity={id:'outdoor',title:'Garden',time:'11:00–12:00',category:'Outdoor',estimate:null,
 place:{id:'outdoor',name:'Garden',latitude:-31.951,longitude:115.864}};
const final:EditableActivity={id:'final',title:'Visit',time:'12:30–13:00',category:'Indoor',estimate:10,
 place:{id:'final',name:'Visit',latitude:-31.952,longitude:115.865}};
const itinerary:SavedItinerary={id:'test-trip',name:'Rain QA',destination:'Perth, Australia',startDate:'2026-12-23',currency:'AUD',
 budget:25,transport:'Walking',accommodation:'',days:[{id:'day1',day:1,items:[fixed,outdoor,final]},{id:'day2',day:2,items:[]}]};
const favorite:SavedPlace={id:'way/123',kind:'attraction',name:'Art Gallery of Western Australia',admission:'unknown',address:'Perth, Australia',
 latitude:-31.950588,longitude:115.860943,url:null,start:null,end:null};
const signal=new AbortController().signal;
const walk:WalkLookup=async()=>({metres:320,seconds:240,source:'local-test'});
const noNetwork=async()=>[];
test('use a verified free Favorite without refetching; preserve the fixed booking, cancel and undo',async()=>{
 let requests=0;
 const result=await proposeVerifiedRain(itinerary,life,context,{city,favorites:[favorite]},walk,signal,async()=>{requests++;return [];});
 assert.equal(requests,0);
 assert.equal(result.status,'ready');
 if(result.status!=='ready')return;
 assert.deepEqual(result.items.map(x=>x.title),['Fixed booking','Art Gallery of Western Australia','Visit']);
 assert.equal(result.items[1].time,outdoor.time);
 assert.equal(result.items[1].estimate,0);
 assert.match(rainReplacementSources(result)[0]?.url??'',/^https:\/\/artgallery\.wa\.gov\.au\//);
 const review=await reviewScenario(itinerary,life,context,result,walk,signal);
 assert.equal(review.status,'ready');
 if(review.status!=='ready')return;
 assert.equal(review.block,null);
 assert.equal(review.hoursNeeded,false);
 assert.equal(confirmScenario(itinerary,life,context,review,false,false),null);
 assert.deepEqual(itinerary.days[0].items,[fixed,outdoor,final]);
 const change=confirmScenario(itinerary,life,context,review,true,false);
 assert.ok(change);
 assert.deepEqual(change.days[0].items[0],fixed);
 assert.equal(change.days[1],itinerary.days[1]);
 assert.deepEqual(undoScenario({...itinerary,days:change.days},life,context,change.token)?.days,itinerary.days);
});
test('allow matching discovery identity but not a guessed map location, unavailable walk, or holiday',async()=>{
 const source=async()=>[{id:'way/123',name:favorite.name,latitude:favorite.latitude!,longitude:favorite.longitude!}];
 const fresh=await proposeVerifiedRain(itinerary,life,context,{city,favorites:[]},walk,signal,source);
 assert.equal(fresh.status,'ready');
 if(fresh.status==='ready')assert.equal(fresh.items.length,3);
 const cases:[SavedItinerary,SavedPlace[],WalkLookup][]=[
  [{...itinerary,startDate:'2026-12-25'},[favorite],walk],
  [{...itinerary,startDate:'2027-01-02'},[favorite],walk],
  [itinerary,[{...favorite,longitude:115.89}],walk],
  [itinerary,[favorite],async()=>null],
  [itinerary,[favorite],async()=>({metres:1850,seconds:3600,source:'slow'})],
  [{...itinerary,days:[{...itinerary.days[0],items:[fixed,{...outdoor,time:'08:00–09:00'},final]}]},[favorite],walk],
  [{...itinerary,accommodation:'Hotel without pin'},[favorite],walk],
 ];
 for(const [plan,favorites,route] of cases){
  const result=await proposeVerifiedRain(plan,life,context,{city,favorites:[...favorites]},route,signal,noNetwork);
  assert.equal(result.status,'ready');
  if(result.status==='ready')assert.deepEqual(result.items,[fixed,final]);
 }
});
test('forged or modified venue suggestions stay ineligible',async()=>{
 const genuine=await proposeVerifiedRain(itinerary,life,context,{city,favorites:[favorite]},walk,signal,noNetwork);
 assert.equal(genuine.status,'ready');
 if(genuine.status!=='ready')return;
 for(const result of [structuredClone(genuine),Object.assign(genuine,{items:genuine.items.map((item,i)=>i===1?{...item,estimate:99}:item)})]){
  const review=await reviewScenario(itinerary,life,context,result,walk,signal);
  assert.equal(review.status,'unavailable');
 }
});

test('Melbourne reuses the existing NGV attraction offline with a date-valid general entry check',async()=>{
 const city=exactDestinationCity('Melbourne, Australia')!;
 const mel={...itinerary,destination:'Melbourne, Australia',days:[{...itinerary.days[0],items:[
  {...fixed,place:{id:'southbank',name:'Southbank',latitude:-37.82202,longitude:144.97092}},
  {...outdoor,place:{id:'park',name:'Park',latitude:-37.8232,longitude:144.9702}},
  {...final,place:{id:'river',name:'River stop',latitude:-37.81845,longitude:144.9696}},
 ]},itinerary.days[1]]};
 let requested=0;
 const result=await proposeVerifiedRain(mel,life,context,{city,favorites:[]},walk,signal,async()=>{requested++;return [];});
 assert.equal(requested,0);
 assert.equal(result.status,'ready');
 if(result.status==='ready'){
  assert.equal(result.items[1].title,'NGV International');
  assert.equal(result.items[1].place?.id,'official:melbourne:1');
 }
});

test('storage normalizes the replacement without invalidating the immediate Undo',async()=>{
 const raw=new Map([[itineraryKey,JSON.stringify([itinerary])]]);
 const storage={getItem:(k:string)=>raw.get(k)??null,setItem:(k:string,v:string)=>{raw.set(k,v);}};
 const before=readItineraries(storage)[0];
 const result=await proposeVerifiedRain(before,life,context,{city,favorites:[favorite]},walk,signal,noNetwork);
 const review=await reviewScenario(before,life,context,result,walk,signal);
 assert.equal(review.status,'ready');
 if(review.status!=='ready')return;
 const applied=confirmScenario(before,life,context,review,true,false);
 assert.ok(applied);
 updateItinerary(storage,before.id,{days:applied.days});
 const after=readItineraries(storage)[0];
 assert.deepEqual(undoScenario(after,life,context,applied.token)?.days,before.days);
});
