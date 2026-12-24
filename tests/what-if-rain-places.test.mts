import assert from 'node:assert/strict';
import test from 'node:test';
import {proposeVerifiedRain,rainReplacementSources} from '../src/utils/whatIfRainPlaces.ts';
import {confirmScenario,reviewScenario,undoScenario} from '../src/utils/whatIfReview.ts';
import {exactDestinationCity} from '../src/utils/itineraryDestination.ts';
import {itineraryKey,readItineraries,updateItinerary,type EditableActivity,type SavedItinerary} from '../src/utils/pipItinerary.ts';
import type {SavedPlace} from '../src/utils/tripPlan.ts';
import {normalizeOsm} from '../src/utils/mapData.ts';
import {recentMappedRainHours} from '../src/utils/rainVisitEvidence.ts';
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


const mapTags={name:'Riverside Art Museum',tourism:'museum',indoor:'yes',fee:'no',
 opening_hours:'Mo-Su 10:00-17:00; PH off','check_date:fee':'2027-04-04','check_date:opening_hours':'2027-04-03'};
const mapped=(tagChange:Record<string,string>={})=>normalizeOsm({elements:[{type:'way',id:456,center:{lat:-31.950588,lon:115.860943},
 tags:{...mapTags,...tagChange}}]})[0];
const aprilContext={...context,localToday:'2027-04-04'};
const aprilTrip={...itinerary,startDate:'2027-04-06'};
test('a newly discovered indoor venue after the old review window uses dated map evidence and retains route/review guards',async()=>{
 let catalogueCalls=0,legs=0;
 const match={...favorite,id:'way/456',name:mapTags.name};
 const result=await proposeVerifiedRain(aprilTrip,life,aprilContext,{city,favorites:[match]},
  async(...args)=>{legs++;return walk(...args);},signal,async()=>{catalogueCalls++;return [mapped()];});
 assert.equal(catalogueCalls,1);
 assert.equal(legs,2);
 assert.equal(result.status,'ready');
 if(result.status!=='ready')return;
 assert.deepEqual(result.items.map(item=>item.title),[fixed.title,mapTags.name,final.title]);
 assert.equal(result.items[1].estimate,0);
 assert.equal(rainReplacementSources(result)[0]?.url,'https://www.openstreetmap.org/way/456');
 const review=await reviewScenario(aprilTrip,life,aprilContext,result,walk,signal);
 assert.equal(review.status,'ready');
 if(review.status!=='ready')return;
 assert.equal(review.block,null);
});
test('reject unknown, restricted, stale, holiday, ambiguous or unsafely located mapped evidence',async()=>{
 const checks=[
  mapped({'check_date:opening_hours':'2027-01-01'}),mapped({'check_date:opening_hours':'2027-04-05'}),mapped({'check_date:fee':''}),
  mapped({fee:'yes'}),mapped({'fee:conditional':'yes @ PH'}),mapped({access:'customers'}),mapped({indoor:'no'}),
  mapped({reservation:'yes'}),mapped({opening_hours:'Apr 06 09:00-12:00; Mo-Su 10:00-17:00'}),
  mapped({opening_hours:'Mo-Fr 10:00-17:00; Tu 11:00-13:00'}),mapped({opening_hours:'Mo-Su 13:00-17:00'}),
  {...mapped(),latitude:-31.98},
 ];
 for(const place of checks){
  const proposal=await proposeVerifiedRain(aprilTrip,life,aprilContext,{city,favorites:[]},walk,signal,async()=>[place]);
  assert.equal(proposal.status,'ready');
  if(proposal.status==='ready')assert.deepEqual(proposal.items,[fixed,final]);
 }
 const holiday=mapped({'check_date:opening_hours':'2027-03-23','check_date:fee':'2027-03-23'});
 assert.equal(recentMappedRainHours(holiday.rainVisit,city,'2027-03-24','2027-03-26'),undefined); // Good Friday
});
test('regular mapped opening windows require local holiday coverage and honor a valid holiday override',()=>{
 const place=mapped({'check_date:opening_hours':'2027-03-23','check_date:fee':'2027-03-23',opening_hours:'Mo-Su 10:00-17:00; PH 11:00-14:00'});
 assert.deepEqual(recentMappedRainHours(place.rainVisit,city,'2027-03-24','2027-03-26')?.hours,{opens:'11:00',closes:'14:00'});
 assert.equal(recentMappedRainHours(place.rainVisit,{...city,country:'ZZ'},'2027-03-24','2027-03-26'),undefined);
});

test('Bad weather ranks near confirmed hotel and checks hotel route at both boundaries',async()=>{
 const start={stayId:'hotel-a',name:'Hotel A',point:[-31.951,115.861] as [number,number]}, end={stayId:'hotel-b',name:'Hotel B',point:[-31.953,115.866] as [number,number]};
 const withStay={...context,stay:{start,return:end,uncertain:false,structured:true,estimates:[]}};
 const plan={...itinerary,accommodation:'Legacy hotel note',days:[{...itinerary.days[0],items:[outdoor,fixed,final].map((item,i)=>i===0?{...item,time:'08:00–09:00'}:item)},itinerary.days[1]]};
 // The verified gallery opens at 10:00; use a later first outdoor visit with room before the booking.
 plan.days[0].items[0]={...outdoor,time:'10:30–11:00'};plan.days[0].items[1]={...fixed,time:'11:30–12:00'};
 const calls:import('../src/utils/walkLessSimulation.ts').WalkQuery[]=[];
 const lookup:WalkLookup=async q=>{calls.push(q);return walk(q,signal);};
 const proposal=await proposeVerifiedRain(plan,life,withStay,{city,favorites:[favorite]},lookup,signal,noNetwork);
 assert.equal(proposal.status,'ready');if(proposal.status!=='ready')return;
 assert.equal(proposal.items[0].title,'Art Gallery of Western Australia');
 const r=await reviewScenario(plan,life,withStay,proposal,lookup,signal);assert.equal(r.status,'ready');if(r.status!=='ready')return;
 assert.equal(r.block,null);assert.ok(calls.some(q=>q.origin[0]===start.point[0]&&q.origin[1]===start.point[1]));
 assert.ok(calls.some(q=>q.destination[0]===end.point[0]&&q.destination[1]===end.point[1]));
});

test('a partial calendar cannot establish ordinary hours on an unlisted likely holiday',()=>{
 const evidence=mapped({'check_date:opening_hours':'2026-12-23','check_date:fee':'2026-12-23'}).rainVisit;
 const hk={name:'Hong Kong',country:'HK',zone:'Asia/Hong_Kong'};
 assert.equal(recentMappedRainHours(evidence,hk,'2026-12-24','2027-01-01'),undefined);
 // A known full public holiday can still select an explicit PH window.
 const confirmed={...evidence!,hours:'Mo-Su 10:00-17:00; PH 11:00-14:00'};
 assert.deepEqual(recentMappedRainHours(confirmed,hk,'2026-12-24','2026-12-25')?.hours,{opens:'11:00',closes:'14:00'});
});

test('collective leave, provisional public dates and part-day holidays cannot prove an all-day PH override',()=>{
 const evidence={...mapped({'check_date:opening_hours':'2026-12-23','check_date:fee':'2026-12-23'}).rainVisit!,hours:'Mo-Su 10:00-17:00; PH 11:00-14:00'};
 const jakarta={name:'Jakarta',country:'ID',zone:'Asia/Jakarta'};
 assert.equal(recentMappedRainHours(evidence,jakarta,'2026-12-24','2026-12-24'),undefined);
 assert.deepEqual(recentMappedRainHours(evidence,jakarta,'2026-12-24','2026-12-25')?.hours,{opens:'11:00',closes:'14:00'});
 assert.deepEqual(recentMappedRainHours(evidence,jakarta,'2026-12-24','2026-12-26')?.hours,{opens:'10:00',closes:'17:00'});
 assert.equal(recentMappedRainHours({...evidence,hoursChecked:'2027-03-09',feeChecked:'2027-03-09'},jakarta,'2027-03-09','2027-03-10'),undefined);
 const brisbane={name:'Brisbane',country:'AU',zone:'Australia/Brisbane'};
 assert.equal(recentMappedRainHours(evidence,brisbane,'2026-12-24','2026-12-24'),undefined);
});

test('known annual jurisdiction calendars preserve ordinary hours; unsupported year and mismatched locality stay unknown',()=>{
 const evidence={...mapped({'check_date:opening_hours':'2027-01-05','check_date:fee':'2027-01-05'}).rainVisit!,hours:'Mo-Su 10:00-17:00; PH off'};
 for(const c of [{name:'London',country:'GB',zone:'Europe/London'},{name:'Paris',country:'FR',zone:'Europe/Paris'},
  {name:'Tokyo',country:'JP',zone:'Asia/Tokyo'},{name:'Singapore',country:'SG',zone:'Asia/Singapore'},
  {name:'Auckland',country:'NZ',zone:'Pacific/Auckland'},city]){
  assert.deepEqual(recentMappedRainHours(evidence,c,'2027-01-06','2027-01-07')?.hours,{opens:'10:00',closes:'17:00'},c.name);
 }
 assert.equal(recentMappedRainHours(evidence,{name:'London',country:'CA',zone:'America/Toronto'},'2027-01-06','2027-01-07'),undefined);
 assert.equal(recentMappedRainHours(evidence,{...city,holidaySubdivision:'AU-NSW'},'2027-01-06','2027-01-07'),undefined);
 assert.equal(recentMappedRainHours({...evidence,hoursChecked:'2031-01-05',feeChecked:'2031-01-05'},city,'2031-01-06','2031-01-07'),undefined);
});
