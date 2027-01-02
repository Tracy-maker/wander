import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyTripFill,fillSnapshot,fillTripDraft,tripCandidates,lodgingAnchorForPip,pipLodgingLocalityIssue} from '../src/utils/pipFillTrip.ts';
const city={lat:38.914,lng:121.6147};
const sight=(id,props={})=>({id,name:id,latitude:38.915,longitude:121.616,source:'Map listings',kind:'park',...props});
const plan={id:'test',destination:'Dalian',startDate:'2031-04-01',days:[{id:'a',day:1,items:[]},{id:'b',day:2,items:[]}]};
test('drafts use attributable same-city places, distribute scarcity, and never invent an address',()=>{
 const rows=tripCandidates(city,[],[sight('Beach'),sight('Garden'),sight('Remote',{latitude:40}),sight('No source',{source:''})],[]);
 const days=fillTripDraft(plan,city,rows,'balanced',false);
 assert.deepEqual(days.map(d=>d.slots.filter(s=>s.activity.place).map(s=>s.activity.title)),[['Beach'],['Garden']]);
 assert.ok(days.every(d=>d.slots.some(s=>s.activity.title==='Lunch break'&&!s.activity.place)));
 assert.deepEqual(plan.days.map(d=>d.items.length),[0,0]);
});
test('time and trip revision guards preserve confirmed stops and never apply a stale draft',()=>{
 const current={...plan,days:[{...plan.days[0],items:[{id:'reservation',title:'Keep this',time:'12:30',category:'Food',estimate:null}]},plan.days[1]]};
 const draft=fillTripDraft(current,city,tripCandidates(city,[],[sight('Garden')],[]),'full',true);
 assert.equal(draft[0].slots.some(s=>s.activity.time==='12:30'),false);
 const selected=draft[0].slots;
 assert.throws(()=>applyTripFill({...current,startDate:'2031-04-02'},fillSnapshot(current),selected),/trip changed/i);
 assert.throws(()=>applyTripFill({...current,budgetIntent:'free'},fillSnapshot(current),selected),/trip changed/i);
 assert.throws(()=>applyTripFill({...current,id:'unrelated'},fillSnapshot(current),selected),/trip changed/i);
 const next=applyTripFill(current,fillSnapshot(current),selected);
 assert.deepEqual(next[0].items.find(s=>s.id==='reservation'),current.days[0].items[0]);
 assert.deepEqual(next[1],current.days[1]);
});
test('free activities only filters paid/unverified sights, not food with unknown prices',()=>{
 const rows=tripCandidates(city,[sight('Free favorite',{admission:'free'})],[sight('Free',{admission:'free'}),sight('Paid',{admission:'paid'})],[sight('Dinner',{kind:'restaurant',rating:4.8})]);
 const days=fillTripDraft({...plan,budgetIntent:'free'},city,rows,'relaxed',false);
 const named=days.flatMap(d=>d.slots).filter(s=>s.activity.place);
 assert.deepEqual(named.filter(s=>s.activity.category!=='Food').map(s=>s.activity.title),['Free favorite','Free']);
 assert.equal(named.filter(s=>s.activity.title==='Dinner').length,1);
 assert.equal(named.find(s=>s.activity.title==='Dinner').activity.estimate,null);
});

test('a booked time range is not open time in either draft or save',()=>{
 const booking={id:'booked',title:'Booked museum',time:'10:00–15:00',category:'Sightseeing',estimate:null};
 const current={...plan,days:[{...plan.days[0],items:[booking]},plan.days[1]]};
 const catalog=tripCandidates(city,[],[sight('Garden'),sight('Tower')],[sight('Bistro',{kind:'restaurant',rating:4.6,hours:'Mo-Su 11:30-14:30'})]);
 const [first,second]=fillTripDraft(current,city,catalog,'full',true);
 for(const time of ['10:00','11:30','12:30','14:30']){
  assert.equal(first.slots.some(slot=>slot.activity.time.split('–')[0]===time),false);
 }
 assert.ok(first.slots.some(slot=>slot.activity.time==='18:30'));
 assert.ok(second.slots.some(slot=>slot.activity.time.split('–')[0]==='12:30'));
 const forged={...second.slots.find(slot=>slot.activity.time.split('–')[0]==='12:30'),dayId:'a'};
 assert.ok(!forged.open&&forged.activity.place);
 assert.throws(()=>applyTripFill(current,fillSnapshot(current),[forged]),/overlaps/);
 assert.deepEqual(applyTripFill(current,fillSnapshot(current),first.slots)[0].items.find(item=>item.id===booking.id),booking);
});

test('a balanced new trip alternates three meals and three sights, respecting known hours',()=>{
 const trip={...plan,days:[plan.days[0]]};
 const rows=tripCandidates(city,[],[
  sight('Morning gallery',{kind:'museum',hours:'Mo-Su 09:00-12:00'}),
  sight('Afternoon museum',{kind:'museum',hours:'Mo-Su 13:00-17:00'}),
  sight('Closed at night park',{hours:'Mo-Su 08:00-16:00',latitude:38.916}),
  sight('Evening waterfront',{kind:'waterfront',hours:'Mo-Su 18:00-22:00'}),
 ],[
  sight('Closed at breakfast cafe',{kind:'cafe',rating:5,hours:'Mo-Su 17:00-18:00'}),
  sight('Breakfast bakery',{kind:'bakery',hours:'Mo-Su 07:00-11:30'}),
  sight('Lunch cafe',{kind:'restaurant',hours:'Mo-Su 11:30-15:00'}),
  sight('Dinner restaurant',{kind:'restaurant',hours:'Mo-Su 17:00-21:00'}),
 ]);
 const [day]=fillTripDraft(trip,city,rows,'balanced',true,0,'',true);
 assert.deepEqual(day.slots.map(slot=>slot.label),['Breakfast','Morning','Lunch','Afternoon','Dinner','Evening']);
 assert.deepEqual(day.slots.map(slot=>slot.activity.title),['Breakfast bakery','Morning gallery','Lunch cafe','Afternoon museum','Dinner restaurant','Evening waterfront']);
 assert.deepEqual(day.slots.map(slot=>slot.activity.time),['09:00–09:45','10:30–12:00','12:30–13:30','14:30–16:00','18:30–19:30','20:30–21:15']);
});

test('unverified evening hours and missing meals remain review-only open time even on a long trip',()=>{
 const days=Array.from({length:150},(_,i)=>({id:'day-'+i,day:i+1,items:[]}));
 const trip={...plan,days};
 const rows=tripCandidates(city,[],[sight('Unknown evening park',{hours:'Mo-Su sunset'})],[]);
 const [first]=fillTripDraft(trip,city,rows,'balanced',true,0,'',true);
 assert.ok(first.slots.find(slot=>slot.label==='Evening')?.open);
 const draft=fillTripDraft(trip,city,[],'balanced',true,0,'',true);
 assert.equal(draft.length,150);
 assert.ok(draft.every(day=>day.slots.length===6&&day.slots.every(slot=>slot.open&&!slot.activity.place)));
 assert.deepEqual(applyTripFill(trip,fillSnapshot(trip),draft.flatMap(day=>day.slots)),days);
});

test('confirmed different return accommodation biases late open slots without inventing travel times',()=>{
 const trip={...plan,days:[plan.days[0]]};
 const depart={lat:38.914,lng:121.5847},returnPoint={lat:38.914,lng:121.6447};
 const rows=tripCandidates(city,[],[
  sight('West garden',{latitude:depart.lat,longitude:depart.lng}),
  sight('East garden',{latitude:returnPoint.lat,longitude:returnPoint.lng}),
 ],[]);
 const [day]=fillTripDraft(trip,city,rows,'balanced',false,0,'',false,undefined,undefined,()=>({...depart,returnPoint}));
 const named=day.slots.filter(s=>s.activity.place);
 assert.deepEqual(named.map(s=>s.activity.title),['West garden'],'unchecked >5 km garden connection is not feasible');
 assert.deepEqual(named.map(s=>[s.activity.time,s.activity.estimate]),[['10:30–11:30',null]]);
 const [onlyHotel]=fillTripDraft(trip,city,rows,'balanced',false,0,'',false,undefined,undefined,()=>returnPoint);
 assert.equal(onlyHotel.slots.find(s=>s.activity.place)?.activity.title,'East garden');
 assert.equal(trip.days[0].items.length,0);
});

test('cross-city and unresolved stay endpoints restrict only the affected days',()=>{
 const trip={...plan,days:[...plan.days,{id:'c',day:3,items:[]}]};
 const stay=(id,checkIn,checkOut,lat,lng)=>({id,name:id,checkIn,checkOut,point:{name:id,latitude:lat,longitude:lng,confirmation:'user-confirmed'},estimate:null});
 const local=stay('Local','2031-04-01','2031-04-02',38.914,121.6147);
 const far=stay('Far','2031-04-02','2031-04-03',35.68,139.76);
 const anchors=date=>lodgingAnchorForPip([local,far],date);
 const rows=tripCandidates(city,[],[sight('Local museum')],[]);
 const result=fillTripDraft(trip,city,rows,'balanced',false,0,'',true,undefined,undefined,anchors);
 assert.equal(result[0].localityIssue,undefined);
 assert.ok(result[0].slots.some(s=>s.activity.title==='Local museum'));
 assert.deepEqual(result.slice(1).map(d=>[d.localityIssue,d.slots]),[['different-locality',[]],['different-locality',[]]]);
 assert.deepEqual(applyTripFill(trip,fillSnapshot(trip),result.flatMap(d=>d.slots)).slice(1),trip.days.slice(1));
 assert.equal(pipLodgingLocalityIssue(city,anchors('2031-04-04')),null);
 assert.equal(pipLodgingLocalityIssue(city,lodgingAnchorForPip([far],'2031-04-02',{start:null,return:null})),null);
 assert.equal(pipLodgingLocalityIssue(city,lodgingAnchorForPip([{...far,point:null}],'2031-04-02')),'unconfirmed-stay');
});

test('Paris fixture: full listed visits fit weekday closures, split hours, fixed appointments and transfer buffers',()=>{
 const city={lat:48.8566,lng:2.3522};
 const place=(name,kind,hours,latitude=48.8566,longitude=2.3522)=>({id:name,name,kind,hours,latitude,longitude,source:'Controlled weekly listing'});
 const trip={...plan,destination:'Paris',startDate:'2031-04-01',days:[{id:'a',items:[{id:'fixed',title:'Booked appointment',category:'Booking',time:'13:00–14:00',estimate:null}]}]};
 const rows=tripCandidates(city,[],[
  place('Closed museum','museum','Mo-Su 09:00-17:00; Tu off'),
  place('Short gallery','museum','Mo-Su 10:30-11:00'),
  place('Split museum','museum','Mo-Su 09:00-11:00,14:00-17:00'),
  place('Daytime garden','park',''),
 ],[place('Breakfast café','cafe','Mo-Su 08:00-11:00')]);
 const [draft]=fillTripDraft(trip,city,rows,'balanced',true,0,'',true);
 const named=draft.slots.filter(slot=>!slot.open);
 assert.ok(named.some(s=>s.activity.title==='Breakfast café'));
 assert.ok(!named.some(s=>['Closed museum','Short gallery'].includes(s.activity.title)));
 assert.ok(named.every(s=>s.activity.time.includes('–')&&s.feasibility?.durationMinutes>0));
 assert.ok(named.some(s=>s.feasibility.hours==='unverified'||s.feasibility.hours==='weekly-listed'));
 assert.deepEqual(applyTripFill(trip,fillSnapshot(trip),named)[0].items.find(s=>s.id==='fixed'),trip.days[0].items[0]);
});
test('Tokyo fixture: saved distant theme park is a clear unplaced choice, not a late short visit; fixed untimed event stays untouched',()=>{
 const city={lat:35.6762,lng:139.6503};
 const favorite={id:'park',kind:'attraction',name:'Tokyo Disneyland',latitude:35.6329,longitude:139.8804,admission:'unknown'};
 const rows=tripCandidates(city,[favorite],[{id:'gallery',name:'Nearby cultural gallery',kind:'museum',latitude:35.6763,longitude:139.6504,source:'Controlled listing',hours:'09:00-17:00'}],[]);
 const trip={...plan,destination:'Tokyo',days:[plan.days[0]]};
 const [draft]=fillTripDraft(trip,city,rows,'full',true,0,'',true);
 assert.ok(draft.unplaced?.some(s=>s.title==='Tokyo Disneyland'&&/dedicated day/i.test(s.reason)));
 assert.ok(!draft.slots.some(s=>s.activity.title==='Tokyo Disneyland'));
 const uncertain={...trip,days:[{...trip.days[0],items:[{id:'fixed',title:'Confirmed event',category:'Event',time:'',eventListing:{id:'event:x',start:'2031-04-01',end:'2031-04-01'},estimate:null}]}]};
 const [blocked]=fillTripDraft(uncertain,city,rows,'full',true,0,'',true);
 assert.equal(blocked.slots.length,0);assert.match(blocked.notes[0],/complete time/);
 assert.deepEqual(applyTripFill(uncertain,fillSnapshot(uncertain),[]),uncertain.days);
});
test('omitting an intermediate draft stop cannot create an unchecked long connection at apply',()=>{
 const city={lat:48.8566,lng:2.3522};
 const make=(id,time,longitude)=>({id,dayId:'a',label:'Visit',source:'Controlled listing',activity:{title:id,time,category:'Sightseeing',estimate:null,place:{id,name:id,latitude:city.lat,longitude}}});
 const trip={...plan,destination:'Paris',days:[plan.days[0]]};
 const first=make('West','10:00–11:00',2.30),middle=make('Central','12:00–13:00',2.355),east=make('East','14:00–15:00',2.41);
 assert.equal(applyTripFill(trip,fillSnapshot(trip),[first,middle,east])[0].items.length,3);
 assert.throws(()=>applyTripFill(trip,fillSnapshot(trip),[first,east]),/more than 5 km/);
 assert.equal(trip.days[0].items.length,0);
});

test('explicit must-visit wins over ordinary favorites and absent requested places remain visible',()=>{
 const trip={...plan,days:[plan.days[0]],budgetScope:{mustDo:['Requested museum','Unlisted exact venue']}};
 const rows=tripCandidates(city,[sight('Favorite garden',{kind:'attraction'})],[sight('Requested museum',{kind:'museum',hours:'Mo-Su 09:00-17:00'})],[]);
 const [day]=fillTripDraft(trip,city,rows,'relaxed',false);
 assert.equal(day.slots.find(slot=>slot.activity.place)?.activity.title,'Requested museum');
 assert.ok(day.unplaced.some(item=>item.title==='Unlisted exact venue'&&item.reason.includes('No matching place')));
 assert.ok(!day.slots.some(slot=>slot.activity.title==='Unlisted exact venue'));
 assert.deepEqual(trip.days[0].items,[]);
});
