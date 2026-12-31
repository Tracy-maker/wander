const test=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
const name='Perth, Australia';
const tripDate='2026-12-22';
function line(points){
 let out='',previous=[0,0];
 for(const p of points)p.forEach((v,i)=>{
  const next=Math.round(v*1e5),delta=next-previous[i];previous[i]=next;
  let n=delta<0?-delta*2-1:delta*2;
  while(n>=32){out+=String.fromCharCode(63+32+(n%32));n=Math.floor(n/32);}
  out+=String.fromCharCode(63+n);
 });
 return out;
}
for(const [scenario,w,setup,removed,priceFallback] of [
 ['Bad weather',390,async()=>{},'park'],
 ['Sleep more',800,async p=>{await p.getByRole('button',{name:'1 hour',exact:true}).click();await p.getByRole('button',{name:'Preview a later start'}).click();},null],
 ['Walk less',390,async p=>{await p.getByRole('button',{name:'Set a walking reduction goal'}).click();await p.getByRole('spinbutton',{name:'Reduce walking by (km)'}).fill('0.5');await p.getByRole('button',{name:'Compare shorter day'}).click();},'optional'],
 ['Spend less',390,async()=>{},'optional'],
 ['Spend less',390,async p=>{await p.getByRole('spinbutton',{name:'Savings goal (AUD)'}).fill('20');await p.getByText('No checked prices yet. Add one').click();await p.getByLabel('Optional, unpaid stop with a price you’ve checked').selectOption('optional');await p.getByRole('spinbutton',{name:'Checked, unpaid price (AUD)'}).fill('25');await p.getByRole('button',{name:'Preview savings'}).click();},'optional',true],
 ['Less time',390,async p=>{await p.getByLabel('Plan by').selectOption('duration');await p.getByLabel('Available minutes').fill('360');await p.getByRole('button',{name:'Preview changes'}).click();},'optional'],
 ['Skip a stop',1360,async p=>{assert.equal(await p.getByRole('button',{name:/Fixed museum/}).count(),0);await p.getByRole('button',{name:'Kings Park',exact:true}).click();await p.getByRole('button',{name:'Optimize remaining route',exact:true}).click();},'park'],
])test(scenario+(priceFallback?' with a checked price':'')+' compares, safely applies and undoes at '+w,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:w,height:850}});
 page.setDefaultTimeout(8000);
 await page.clock.setFixedTime(new Date('2026-12-19T04:00:00Z'));
 const calls=[];
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==base.origin)return route.abort();
  if(url.pathname==='/api/route-estimate'){
   const q=route.request().postDataJSON();calls.push(q);
   return route.fulfill({json:{status:'ok',coverage:'network',region:scenario==='Bad weather'?'geoapify':'perth',routes:[{totalSeconds:600,arriveAt:q.date+'T09:10:00',
    legs:[{mode:'WALK',distance:780,geometrySource:'street_network',legGeometry:{points:line([q.origin,q.destination])}}]}]}});
  }
  return url.pathname.startsWith('/api/')?route.fulfill({status:503,json:{}}):route.continue();
 });
 await page.addInitScript(({name,tripDate,savedOptionalPrice})=>{
  const make=(id,title,time,category,estimate,latitude)=>({id,title,time,category,estimate,place:{id:'poi-'+id,name:title,latitude,longitude:115.86}});
  const saved={id:'six',name:'Perth QA',destination:name,startDate:tripDate,currency:'AUD',budget:120,source:'manual',days:[{id:'d1',day:1,items:[
   make('park','Kings Park','08:00–08:30','Outdoor',null,-31.96),
   {...make('fixed','Fixed museum','11:30–12:10','Reservation',null,-31.95),eventListing:{id:'event:qa-event',source:'QA fixture event',start:tripDate,end:tripDate,listedTime:{start:'11:30',end:'12:10',zone:'Australia/Perth'}}},
   {id:'lunch',title:'Lunch · place to choose',time:'13:00–13:30',category:'Food',estimate:null},
   {...make('optional','Optional gallery','15:00–16:00','Indoor',savedOptionalPrice?25:null,-31.93),...(savedOptionalPrice?{optionalUnpaidEstimateCurrency:'AUD'}:{})},
  ]},{id:'d2',day:2,items:[]}]};
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([saved,{...saved,id:'other',name:'Do not change',days:[{id:'only-day',day:1,items:[]}]}]));
  localStorage.setItem('wander.trip.map-city.v1.six',JSON.stringify({destination:name,city:{name,country:'AU',lat:-31.95,lng:115.86,zone:'Australia/Perth'}}));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',expenses:[{id:'a',name:'Unrelated coffee',amount:500,currency:'AUD',day:'2026-12-18',category:'Food'}]}));
 },{name,tripDate,savedOptionalPrice:scenario==='Spend less'&&!priceFallback});
 const read=()=>page.evaluate(()=>({trips:JSON.parse(localStorage.getItem('wander.pip.itineraries.v1')),ledger:localStorage.getItem('wanderwhiz.trip.v1')}));
 await page.goto(base.origin+'/trip/pip/six?view=what-if');
 const panel=page.getByRole('region',{name:'What If?',exact:true});
 await panel.getByRole('heading',{name:'What would you like to change today?'}).waitFor();
 assert.deepEqual(await panel.getByRole('region',{name:'Choose a scenario'}).locator('button strong').allTextContents(),
  ['Bad weather','Sleep more','Walk less','Spend less','Less time','Skip a stop']);
 assert.ok(await panel.getByRole('region',{name:'Choose a scenario'}).getByRole('button').evaluateAll(buttons=>buttons.every(button=>{
  const icon=button.querySelector('svg').getBoundingClientRect(),label=button.querySelector('strong').getBoundingClientRect();
  return icon.right<label.left&&Math.abs((icon.top+icon.bottom-label.top-label.bottom)/2)<3;
 })));
 const before=await read();
 assert.equal(calls.length,0);
 const open=async()=>{await panel.getByRole('button',{name:scenario,exact:true}).click();await setup(panel);};
 await open();
 assert.ok(await panel.getByText('What happens next?',{exact:true}).count()<=1,'no repeated scenario guidance');
 assert.equal(await panel.getByText('Plans change. Your trip can too.',{exact:true}).count(),1);
 const review=panel.getByRole('region',{name:scenario==='Sleep more'?'Timing comparison':'Scenario comparison',exact:true});
 await review.getByRole('heading',{name:'Original',exact:true}).waitFor();
 await review.getByRole('heading',{name:'Recommended plan',exact:true}).waitFor();
 const metrics=review.getByRole('table',{name:'Plan comparison'});
 for(const name of ['Start','Finish','Scheduled day span','Scheduled visits','Scheduled meals & rest','Walking time (estimated)','Stops'])assert.equal(await metrics.getByRole('rowheader',{name,exact:true}).count(),1);
 assert.equal(await review.locator('[aria-label="Goal outcome"]').count(),1);
 if(process.env.WANDER_DECISION_PROOF){await page.evaluate(()=>{document.activeElement.blur();window.scrollTo(0,0);});await page.screenshot({path:process.env.WANDER_DECISION_PROOF+'/'+scenario.toLowerCase().replace(/ /g,'-')+'-'+w+(priceFallback?'-manual-price':'')+'.png',fullPage:true});}

 if(scenario==='Bad weather')assert.equal(await review.getByRole('link',{name:'Geoapify',exact:true}).getAttribute('href'),'https://www.geoapify.com/');
 assert.deepEqual(await read(),before,'preview is not a write');
 assert.equal(await panel.getByRole('region',{name:'Choose a scenario'}).count(),0,'the six chooser tiles collapse after selection');
 await panel.getByRole('button',{name:'Back to scenarios'}).waitFor();
 assert.equal(await review.isVisible(),true,'the result remains available in the focused scenario');
 await review.getByRole('button',{name:'Keep original'}).click();
 await panel.getByRole('heading',{name:'What would you like to change today?'}).waitFor();
 assert.deepEqual(await read(),before,'keeping original does not write');
 await open();
 await review.getByRole('heading',{name:'Original',exact:true}).waitFor();
 await review.getByText('Compare on map',{exact:true}).click();
 const map=review.getByRole('region',{name:'Compare routes on the map'}).locator('.ww-myplan-map-surface');
 await map.waitFor();
 assert.ok((await map.boundingBox()).height>=280,'comparison map needs usable vertical space');
 await review.getByText('Compare on map',{exact:true}).click();
 assert.ok(await review.getByRole('button',{name:'Use this plan',exact:true}).evaluate(el=>el.getBoundingClientRect().height>=44));

 assert.ok(calls.length>=2&&calls.every(q=>q.mode==='walk'&&q.date===tripDate&&[q.origin,q.destination].every(point=>[-31.96,-31.95,-31.93].includes(point[0]))));
 if(scenario==='Bad weather')await review.getByText(/Forecast unavailable · assuming rain/).waitFor();
 if(scenario==='Walk less')await review.getByText('0.78 km less walking',{exact:true}).waitFor();
 if(scenario==='Spend less'){
  await review.getByRole('heading',{name:/Save an estimated AUD 25\.00 by skipping Optional gallery/}).waitFor();
  const amounts=await review.getByRole('table',{name:'Plan comparison'}).getByRole('row',{name:/Estimated stop cost/}).locator('[data-comparison-value]').allTextContents();
  assert.deepEqual(amounts.map(text=>text.replace(/\s+/g,' ').trim()),['AUD 25.00','AUD 0.00']);
  assert.equal(await review.getByRole('rowheader',{name:'Estimated stop cost',exact:true}).count(),1);
  await review.getByText(/Only checked optional stop costs are priced here/).waitFor();
 }
 const apply=review.getByRole('button',{name:'Use this plan',exact:true});
 if(scenario==='Sleep more'||scenario==='Skip a stop'){
  assert.equal(await apply.isDisabled(),true);
  await review.getByRole('checkbox',{name:/checked that the rescheduled places/}).check();
 }
 if(await apply.isDisabled())await review.getByRole('checkbox',{name:/checked that the rescheduled places/}).check();
 await apply.click();
 await panel.getByRole('button',{name:'Undo last change'}).waitFor();
 const changed=await read();
 const after=changed.trips[0].days[0].items;
 if(removed){
  assert.ok(!after.some(i=>i.id===removed));
  assert.equal(changed.trips[0].whatIfDeferred[0].stop.id,removed);
  await panel.getByRole('complementary',{name:'Still want to visit?'}).waitFor();
 }
 else assert.equal(after[0].time,'09:00–09:30');
 assert.deepEqual(after.find(i=>i.id==='fixed'),before.trips[0].days[0].items[1]);
 assert.deepEqual(after.find(i=>i.id==='lunch'),before.trips[0].days[0].items[2]);
 assert.equal(changed.trips[0].budget,120);
 assert.equal(changed.ledger,before.ledger);
 assert.deepEqual(changed.trips[0].days[1],before.trips[0].days[1]);
 assert.deepEqual(changed.trips[1],before.trips[1]);
 await panel.getByRole('button',{name:'Undo last change'}).click();
 await panel.getByText('Original plan restored.').waitFor();
 assert.deepEqual((await read()).trips[0].days,before.trips[0].days);
 assert.equal((await read()).trips[0].whatIfDeferred,undefined);
 await page.reload();await panel.getByRole('heading',{name:'What would you like to change today?'}).waitFor();assert.deepEqual((await read()).trips[0].days,before.trips[0].days);assert.equal((await read()).ledger,before.ledger);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

test('A Perth trip already underway uses Perth time, and a stop starting after preview cannot be removed',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:850},timezoneId:'America/Los_Angeles'});
 page.setDefaultTimeout(8000);
 await page.clock.setFixedTime(new Date('2027-01-01T02:00:00Z')); // 10:00 Jan 1 Perth; Dec 31 on the device.
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==base.origin)return route.abort();
  if(url.pathname==='/api/route-estimate'){
   const q=route.request().postDataJSON();
   return route.fulfill({json:{status:'ok',coverage:'network',region:'perth',routes:[{totalSeconds:300,arriveAt:q.date+'T09:05:00',
    legs:[{mode:'WALK',distance:520,geometrySource:'street_network',legGeometry:{points:line([q.origin,q.destination])}}]}]}});
  }
  return url.pathname.startsWith('/api/')?route.fulfill({status:503,json:{}}):route.continue();
 });
 await page.addInitScript(({name})=>{
  const stop=(id,title,time,category,i)=>({id,title,time,category,estimate:null,place:{id:'place-'+id,name:title,latitude:-31.965+i/1000,longitude:115.86}});
  const date='2027-01-01';
  const items=[
   stop('breakfast','Breakfast','08:00–08:30','Breakfast',0),
   stop('market','Morning market','09:45–10:30','Outdoor',1),
   stop('optional','Optional gallery','11:30–12:00','Indoor',2),
   stop('booked','Reserved lunch','13:00–14:00','Reservation',3),
   stop('paid','Paid exhibition','15:00–16:00','Indoor',4),
  ];
  const trip={id:'active',name:'Perth underway',destination:name,startDate:date,currency:'AUD',budget:100,source:'manual',days:[{id:'d',day:1,items}]};
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([trip]));
  localStorage.setItem('wander.trip.map-city.v1.active',JSON.stringify({destination:name,city:{name,country:'AU',lat:-31.95,lng:115.86,zone:'Australia/Perth'}}));
  localStorage.setItem('wander.trip.lifecycle.v1.active',JSON.stringify({stage:'traveling',visits:[{id:'breakfast',title:'Breakfast',date}],reviewedDates:[],notes:[]}));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',expenses:[{id:'x',name:'Paid exhibition',amount:1800,currency:'AUD',day:'2026-12-28',category:'Other',itineraryId:'active'}]}));
 },{name});
 await page.goto(base.origin+'/trip/pip/active?view=what-if');
 const panel=page.getByRole('region',{name:'What If?',exact:true});
 const state=()=>page.evaluate(()=>['wander.pip.itineraries.v1','wander.trip.lifecycle.v1.active','wanderwhiz.trip.v1'].map(key=>localStorage.getItem(key)));
 const before=await state();
 const open=async()=>{
  await panel.getByRole('button',{name:'Skip a stop',exact:true}).click();
  for(const title of ['Breakfast','Morning market','Reserved lunch','Paid exhibition']){
   assert.equal(await panel.getByRole('button',{name:new RegExp(title)}).count(),0,title);
  }
  await panel.getByRole('button',{name:'Optional gallery',exact:true}).click();
  await panel.getByRole('button',{name:'Optimize remaining route',exact:true}).click();
  await panel.getByRole('heading',{name:'Skip Optional gallery.',exact:true}).waitFor();
 };
 await open();
 const apply=panel.getByRole('button',{name:'Use this plan',exact:true});
 await apply.click();
 const undo=panel.getByRole('button',{name:'Undo last change'});
 await undo.waitFor();
 const after=await state();
 assert.deepEqual(JSON.parse(after[0])[0].days[0].items.map(item=>item.id),['breakfast','market','booked','paid']);
 assert.deepEqual(after.slice(1),before.slice(1));
 await undo.click();
 await panel.getByRole('button',{name:'Skip a stop',exact:true}).waitFor();
 const restored=await state();
 assert.deepEqual(JSON.parse(restored[0])[0].days,JSON.parse(before[0])[0].days);
 assert.deepEqual(restored.slice(1),before.slice(1));
 await open();
 await page.clock.setFixedTime(new Date('2027-01-01T03:30:00Z')); // Optional gallery is now starting.
 await apply.click();
 await panel.getByText(/comparison expired or the trip changed/i).waitFor();
 assert.deepEqual(await state(),restored);
});

test('all six scenes offer in-place recovery; Sleep more can apply reviewed times in one step',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:850}});
 page.setDefaultTimeout(8000);
 await page.clock.setFixedTime(new Date('2026-12-19T04:00:00Z'));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==base.origin)return route.abort();
  if(url.pathname==='/api/route-estimate'){
   const q=route.request().postDataJSON();
   return route.fulfill({json:{status:'ok',coverage:'network',region:'perth',routes:[{totalSeconds:600,arriveAt:q.date+'T09:10:00',
    legs:[{mode:'WALK',distance:780,geometrySource:'street_network',legGeometry:{points:line([q.origin,q.destination])}}]}]}});
  }
  return url.pathname.startsWith('/api/')?route.fulfill({status:503,json:{}}):route.continue();
 });
 await page.addInitScript(({name,tripDate})=>{
  const stops=[['gallery','Art Gallery','', 'Gallery'],['park','Kings Park','12:00–12:40','Outdoor'],['cafe','Cafe','14:00–14:30','Indoor'],['booking','Booked tour','17:00–18:00','Reservation']];
  const items=stops.map(([id,title,time,category],index)=>({id,title,time,category,estimate:null,place:{id,name:title,latitude:-31.95-index/100,longitude:115.86}}));
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'recover',name:'Recover schedule',destination:name,startDate:tripDate,currency:'AUD',budget:0,source:'manual',days:[{id:'d1',day:1,items}]}]));
  localStorage.setItem('wander.trip.map-city.v1.recover',JSON.stringify({destination:name,city:{name,country:'AU',lat:-31.95,lng:115.86,zone:'Australia/Perth'}}));
 },{name,tripDate});
 const raw=()=>page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1'));
 const saved=await (async()=>{await page.goto(base.origin+'/trip/pip/recover?view=what-if');return raw();})();
 const panel=page.getByRole('region',{name:'What If?',exact:true});
 for(const scene of ['Bad weather','Walk less','Spend less','Less time','Skip a stop','Sleep more']){
  await panel.getByRole('button',{name:scene,exact:true}).click();
  const help=panel.getByRole('region',{name:'Times in this comparison'});
  assert.equal(await help.isVisible(),false);
  await panel.locator('.ww-what-if-diagnostics > summary').click();
  await help.getByRole('region',{name:'Stops that need times'}).getByText('Art Gallery',{exact:true}).waitFor();
  await panel.locator('.ww-what-if-diagnostics > summary').click();
  assert.equal(page.url(),base.origin+'/trip/pip/recover?view=what-if');
  assert.equal(await raw(),saved);
  if(scene!=='Sleep more')await panel.getByRole('button',{name:'Back to scenarios'}).first().click();
 }
 assert.equal(await raw(),saved);
 await panel.getByRole('button',{name:'30 min',exact:true}).click();
 await panel.getByRole('button',{name:'Preview a later start'}).click();
 const result=panel.getByRole('region',{name:'Timing comparison'});
 await result.getByText('Preview with draft times. My Itinerary is unchanged.').waitFor();
 const apply=result.getByRole('button',{name:'Use this plan'});
 assert.equal(await apply.isDisabled(),true);
 assert.equal(await raw(),saved);
 await result.getByRole('checkbox',{name:/reviewed the draft times/}).check();
 assert.equal(await raw(),saved);
 await apply.click();
 await panel.getByRole('button',{name:'Undo last change'}).waitFor();
 const items=JSON.parse(await raw())[0].days[0].items;
 assert.equal(items[0].time,'09:30–11:00');
 assert.equal(items[3].time,'17:00–18:00');
 await panel.getByRole('button',{name:'Undo last change'}).click();
 await panel.getByText('Original plan restored.').waitFor();
 assert.equal(JSON.parse(await raw())[0].days[0].items[0].time,'');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

test('a missing pin is fixed from What If only after the traveler confirms it',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1360,height:850}});
 page.setDefaultTimeout(8000);
 await page.clock.setFixedTime(new Date('2026-12-19T04:00:00Z'));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  return url.origin!==base.origin?route.abort():url.pathname.startsWith('/api/')?route.fulfill({status:503,json:{}}):route.continue();
 });
 await page.addInitScript(({name,tripDate})=>{
  const items=[
   {id:'gallery',title:'Art Gallery',time:'09:00–10:30',category:'Gallery',estimate:35},
   {id:'park',title:'Kings Park',time:'12:00–12:40',category:'Outdoor',estimate:null,place:{id:'park',name:'Kings Park',latitude:-31.965,longitude:115.83}},
  ];
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'recover-pin',name:'Recover map location',destination:name,startDate:tripDate,currency:'AUD',budget:50,source:'manual',days:[{id:'d1',day:1,items}]}]));
  localStorage.setItem('wander.trip.map-city.v1.recover-pin',JSON.stringify({destination:name,city:{name,country:'AU',lat:-31.95,lng:115.86,zone:'Australia/Perth'}}));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',saved:[{id:'gallery-favorite',name:'Perth Art Gallery',kind:'attraction',city:{name:'Perth',country:'AU'},latitude:-31.952,longitude:115.861}]}));
 },{name,tripDate});
 const raw=()=>page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1'));
 await page.goto(base.origin+'/trip/pip/recover-pin?view=what-if');
 const panel=page.getByRole('region',{name:'What If?',exact:true});
 const back=panel.getByRole('button',{name:'Back to scenarios'});
 await panel.getByRole('button',{name:'Sleep more',exact:true}).click();
 const before=await raw();
 assert.ok((await back.boundingBox()).width<200);
 const bounds=await panel.boundingBox();assert.ok(bounds.width>=1000&&bounds.width<=1088&&Math.abs(bounds.x-(1360-bounds.width)/2)<=2&&bounds.x+bounds.width<=1361,'wide comparison uses the centered reading workspace without overflowing');
 await panel.locator('.ww-what-if-diagnostics > summary').click();
 await panel.getByRole('button',{name:'Check map pin: Art Gallery'}).click();
 const form=panel.getByRole('form',{name:'Confirm map location'});
 await form.getByRole('combobox',{name:'Map location'}).selectOption('gallery-favorite');
 assert.equal(await raw(),before);
 await form.getByRole('button',{name:'Confirm location',exact:true}).click();
 await panel.getByText('Map location confirmed. Try the comparison again.').waitFor();
 const after=JSON.parse(await raw())[0].days[0].items;
 assert.equal(after[0].place.id,'gallery-favorite');
 assert.equal(after[0].time,'09:00–10:30');
 assert.equal(after[0].estimate,35);
 assert.equal(after[1].place.id,'park');
 assert.equal(page.url(),base.origin+'/trip/pip/recover-pin?view=what-if');
});

test('time actions stay above a short scrollable checklist on phones and desktop',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 for(const width of [390,1440]){
  const page=await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce'});
 page.setDefaultTimeout(8000);
  await page.clock.setFixedTime(new Date('2026-12-19T04:00:00Z'));
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   return url.origin!==base.origin?route.abort():url.pathname.startsWith('/api/')?route.fulfill({status:503,json:{}}):route.continue();
  });
  await page.addInitScript(({name,tripDate})=>{
   const items=[
    ...Array.from({length:12},(_,i)=>({id:'place'+i,title:'Place '+(i+1),time:'',category:'Activity',estimate:null,place:{id:'poi'+i,name:'Place '+(i+1),latitude:-31.95-i*.002,longitude:115.86}})),
    {id:'meal',title:'Lunch · place to choose',time:'13:30–14:00',category:'Food',estimate:null},
    {id:'fixed',title:'Booked concert',time:'18:30',category:'Reservation',estimate:null}
   ];
   localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'short-help',name:'Short checklist',destination:name,startDate:tripDate,currency:'AUD',budget:0,source:'manual',days:[{id:'day',day:1,items}]}]));
   localStorage.setItem('wander.trip.map-city.v1.short-help',JSON.stringify({destination:name,city:{name,country:'AU',lat:-31.95,lng:115.86,zone:'Australia/Perth'}}));
  },{name,tripDate});
  await page.goto(base.origin+'/trip/pip/short-help?view=what-if');
  const panel=page.getByRole('region',{name:'What If?',exact:true});
  await panel.getByRole('button',{name:'Bad weather',exact:true}).click();
  const result=panel.getByRole('region',{name:'Scenario comparison'});
  await result.getByRole('heading',{name:/Visit-time draft|No confirmed alternative|Plan to review/}).waitFor();
  assert.equal(await panel.getByRole('region',{name:'Times in this comparison'}).isVisible(),false);
  await panel.locator('.ww-what-if-diagnostics > summary').click();
  const help=panel.getByRole('region',{name:'Times in this comparison'});
  const rows=help.getByRole('region',{name:'Stops that need times',exact:true});
  const action=help.getByRole('button',{name:'Review suggested times'});
  await rows.locator('..').getByText('Scroll to see more').waitFor();
  await panel.getByRole('region',{name:'Scenario comparison'}).waitFor();
  assert.ok((await result.boundingBox()).y<(await help.boundingBox()).y,'recommendation precedes technical details');
  const [a,b,c]=await Promise.all([action.boundingBox(),rows.boundingBox(),help.boundingBox()]);
  assert.ok(a.y<b.y,'the main action appears before the issues');
  if(width>1000)assert.ok(a.x>c.x+c.width/2,'desktop actions sit on the right');
  assert.equal(await rows.getByText('Time missing',{exact:true}).count(),12);
  assert.equal(await rows.evaluate(el=>[...el.querySelectorAll('li')].filter(row=>row.getBoundingClientRect().bottom<=el.getBoundingClientRect().bottom+1).length),width<851?4:5);
  assert.equal(await help.getByText('Booked concert',{exact:true}).isVisible(),false);
  await help.getByText('1 protected stop',{exact:true}).click();
  await help.getByText('Booked concert',{exact:true}).waitFor();
  assert.equal(await panel.getByRole('button',{name:/Check map pin: Lunch/}).count(),0);
  await help.getByRole('button',{name:'Edit missing details',exact:true}).click();
  await help.getByRole('region',{name:'Edit visit times',exact:true}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.close();
 }
});

test('severe weather is an official-source safety stop, not a suggested indoor trip',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:850}});
 page.setDefaultTimeout(8000);
 const routeCalls=[];
 await page.clock.setFixedTime(new Date('2026-12-20T03:00:00Z'));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==base.origin)return route.abort();
  if(url.pathname==='/api/route-estimate'){routeCalls.push(url.pathname);return route.fulfill({status:503,json:{}});}
  return url.pathname.startsWith('/api/')?route.fulfill({status:503,json:{}}):route.continue();
 });
 await page.addInitScript(({name,tripDate})=>{
  const items=[{id:'fixed',title:'Museum booking',time:'15:00–16:00',category:'Reservation',estimate:null,place:{id:'m',name:'Museum',latitude:-31.95,longitude:115.86}}];
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'weather-risk',name:'Weather test',destination:name,startDate:tripDate,currency:'AUD',budget:0,source:'manual',days:[{id:'d1',day:1,items}]}]));
  localStorage.setItem('wander.trip.map-city.v1.weather-risk',JSON.stringify({destination:name,city:{name,country:'AU',lat:-31.95,lng:115.86,zone:'Australia/Perth'}}));
 },{name,tripDate});
 await page.goto(base.origin+'/trip/pip/weather-risk?view=what-if&scenario=bad-weather');
 const panel=page.getByRole('region',{name:'What If?',exact:true});
 const before=await page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1'));
 const weatherSettings=panel.getByLabel('Condition to simulate');
 if(!await weatherSettings.isVisible()){await panel.getByText('Edit weather condition',{exact:true}).click();}
 await weatherSettings.selectOption('flood');
 await panel.getByRole('button',{name:'Review weather plan',exact:true}).click();
 const alert=panel.getByRole('alert');
 await alert.getByText('Flooding (simulation)',{exact:true}).waitFor();
 await alert.getByText(/Pause affected travel/).waitFor();
 assert.match(await alert.getByRole('link').getAttribute('href'),/^https:\/\/www\.bom\.gov\.au\//);
 assert.equal(await panel.getByRole('button',{name:'Use this plan'}).count(),0);
 assert.equal(routeCalls.length,0);
 assert.equal(await page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1')),before);
});

test('Confirmed hotel transfer keeps all six scenarios available, checks both hotel legs, saves only activities and undoes at mobile',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:850}});page.setDefaultTimeout(10000);
 const date='2030-01-02',calls=[];
 await page.clock.setFixedTime(new Date('2030-01-01T04:00:00Z'));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());if(url.origin!==base.origin)return route.abort();
  if(url.pathname==='/api/route-estimate'&&route.request().method()==='POST'){
   const q=route.request().postDataJSON();calls.push(q);return route.fulfill({json:{status:'ok',coverage:'network',region:'perth',routes:[{totalSeconds:600,arriveAt:q.date+'T09:10:00',legs:[{mode:'WALK',distance:780,geometrySource:'street_network',legGeometry:{points:line([q.origin,q.destination])}}]}]}});
  }
  return url.pathname.startsWith('/api/')?route.fulfill({status:503,json:{}}):route.continue();
 });
 await page.addInitScript(({name,date})=>{
  const item=(id,title,time,category,latitude)=>({id,title,time,category,estimate:null,place:{id:'poi-'+id,name:title,latitude,longitude:115.86}});
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'what-if-stay',name:'Perth stay QA',destination:name,startDate:'2030-01-01',currency:'AUD',budget:1200,source:'manual',days:[{id:'arrive',day:1,items:[]},{id:'transfer',day:2,items:[item('park','Kings Park','08:00–08:30','Outdoor',-31.96),item('fixed','Fixed museum','11:30–12:10','Reservation',-31.95),item('optional','Optional gallery','15:00–16:00','Indoor',-31.93)]},{id:'end',day:3,items:[]}]}]));
  const stay=(id,checkIn,checkOut,latitude)=>({id:id.replaceAll(' ','-'),name:id,checkIn,checkOut,point:{name:id,latitude,longitude:115.86,confirmation:'user-confirmed'},estimate:null});
  localStorage.setItem('wander.trip.stays.v1.guest:what-if-stay',JSON.stringify({schema:1,kind:'wanderwhiz-accommodation',tripId:'what-if-stay',stays:[stay('Hotel A','2030-01-01',date,-31.97),stay('Hotel B',date,'2030-01-03',-31.92)]}));
 },{name,date});
 await page.goto(base.origin+'/trip/pip/what-if-stay?view=what-if');
 const panel=page.getByRole('region',{name:'What If?',exact:true});
 // Day selector is offered after selecting a scenario.
 await panel.getByRole('button',{name:'Skip a stop',exact:true}).click();
 await panel.getByLabel('Day to compare').selectOption('1');
 await panel.getByRole('button',{name:'Back to scenarios'}).click();
 const buttons=panel.getByRole('region',{name:'Choose a scenario'}).getByRole('button');
 assert.deepEqual(await buttons.locator('strong').allTextContents(),['Bad weather','Sleep more','Walk less','Spend less','Less time','Skip a stop']);
 assert.ok(await buttons.evaluateAll(rows=>rows.every(button=>!button.disabled)));
 await panel.getByText(/Depart from Hotel A · Return to Hotel B/).waitFor();
 const read=()=>page.evaluate(()=>({trips:JSON.parse(localStorage.getItem('wander.pip.itineraries.v1')),stays:localStorage.getItem('wander.trip.stays.v1.guest:what-if-stay')}));
 const before=await read();
 await panel.getByRole('button',{name:'Skip a stop'}).click();
 await panel.getByRole('button',{name:'Optional gallery',exact:true}).click();
 await panel.getByRole('button',{name:'Optimize remaining route',exact:true}).click();
 const review=panel.getByRole('region',{name:'Scenario comparison'});
 await review.getByRole('heading',{name:'Original',exact:true}).waitFor();
 assert.equal(await review.getByRole('table',{name:'Plan comparison'}).getByRole('rowheader',{name:'Hotel departure (estimated)',exact:true}).count(),1);
 assert.equal(await review.getByRole('table',{name:'Plan comparison'}).getByRole('rowheader',{name:'Hotel return (estimated)',exact:true}).count(),1);
 assert.ok(calls.some(q=>q.origin[0]===-31.97));assert.ok(calls.some(q=>q.destination[0]===-31.92));
 assert.deepEqual(await read(),before);
 await review.getByRole('button',{name:'Use this plan',exact:true}).click();
 const undo=panel.getByRole('button',{name:'Undo last change'});await undo.waitFor();
 const after=await read();assert.deepEqual(after.trips[0].days[1].items.map(i=>i.id),['park','fixed']);assert.equal(after.stays,before.stays);
 await undo.click();assert.deepEqual((await read()).trips[0].days,before.trips[0].days);
 assert.equal((await read()).stays,before.stays);
});

// An optional POI with no saved time is a recoverable planning input, not a
// reason to end any of the six decisions. No live supplier is called here.
for(const scenario of ['Bad weather','Sleep more','Walk less','Spend less','Less time','Skip a stop'])test('missing visit time gives actionable recovery in '+scenario,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});page.setDefaultTimeout(10000);
 await page.clock.setFixedTime(new Date('2026-12-19T04:00:00Z'));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());if(url.origin!==base.origin)return route.abort();
  if(url.pathname==='/api/route-estimate'){
   const q=route.request().postDataJSON();return route.fulfill({json:{status:'ok',coverage:'network',region:'perth',routes:[{totalSeconds:300,arriveAt:q.date+'T09:05:00',legs:[{mode:'WALK',distance:500,geometrySource:'street_network',legGeometry:{points:line([q.origin,q.destination])}}]}]}});
  }
  return url.pathname.startsWith('/api/')?route.fulfill({status:503,json:{}}):route.continue();
 });
 await page.addInitScript(({name,tripDate})=>{
  const make=(id,title,time,category,latitude)=>({id,title,time,category,estimate:null,place:{id:'qa-'+id,name:title,latitude,longitude:115.86}});
  const items=[make('a','Morning park','08:00–08:30','Outdoor',-31.96),make('b','Untimed visit','','Sightseeing',-31.955),make('c','Booked museum','11:30–12:00','Reservation',-31.95),{...make('d','Optional gallery','15:00–16:00','Indoor',-31.945),estimate:25,optionalUnpaidEstimateCurrency:'AUD'}];
  const trip={id:'missing',name:'Missing time QA',destination:name,startDate:tripDate,currency:'AUD',budget:100,source:'manual',days:[{id:'d1',day:1,items},{id:'d2',day:2,items:[]}]};
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([trip]));localStorage.setItem('wander.trip.map-city.v1.missing',JSON.stringify({destination:name,city:{name,country:'AU',lat:-31.95,lng:115.86,zone:'Australia/Perth'}}));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',expenses:[]}));
 },{name,tripDate});
 const read=()=>page.evaluate(()=>[localStorage.getItem('wander.pip.itineraries.v1'),localStorage.getItem('wanderwhiz.trip.v1')]);
 await page.goto(base.origin+'/trip/pip/missing?view=what-if');const panel=page.getByRole('region',{name:'What If?',exact:true});
 const before=await read();await panel.getByRole('button',{name:scenario,exact:true}).click();
 const help=panel.getByRole('region',{name:'Missing visit times'});
 // Use the accessible label on the section; all controls remain in What If.
 const missingToggle=panel.getByText('Review missing visit times',{exact:true});
 await missingToggle.waitFor();
 if(!await help.getByRole('button',{name:'Suggest visit times',exact:true}).isVisible())await missingToggle.click();
 await help.getByRole('button',{name:'Suggest visit times',exact:true}).waitFor();
 await help.getByRole('button',{name:'Set untimed visits aside',exact:true}).click();
 if(scenario==='Sleep more'){await panel.getByRole('button',{name:'2 hours',exact:true}).click();await panel.getByRole('button',{name:'Preview a later start'}).click();}
 if(scenario==='Walk less'){await panel.getByRole('spinbutton',{name:'Reduce walking by (km)'}).fill('0.1');await panel.getByRole('button',{name:'Compare shorter day'}).click();}
 if(scenario==='Less time'){await panel.getByLabel('Finish by (local time)').fill('14:40');await panel.getByRole('button',{name:'Preview changes'}).click();}
 if(scenario==='Skip a stop'){await panel.getByRole('button',{name:'Morning park',exact:true}).click();await panel.getByRole('button',{name:'Optimize remaining route',exact:true}).click();}
 const review=panel.getByRole('region',{name:scenario==='Sleep more'?'Timing comparison':'Scenario comparison',exact:true});
 await review.getByRole('heading',{name:/Recommended plan|Set-aside option|Plan to review/}).waitFor();
 assert.deepEqual(await read(),before,'no write during recovery');
 const use=review.getByRole('button',{name:'Use this plan',exact:true});
 await use.waitFor(); // with verified fixture routes and a flexible untimed visit, a saveable plan must exist
 if(await use.count()){
  if(await use.isDisabled())await review.getByRole('checkbox',{name:/checked that/}).check();
  await use.click();await panel.getByRole('button',{name:'Undo last change'}).waitFor();
  const after=JSON.parse((await read())[0])[0];assert.ok(!after.days[0].items.some(i=>i.id==='b'));assert.ok(after.days[0].items.some(i=>i.id==='c'));assert.ok(after.whatIfDeferred.some(i=>i.stop.id==='b'));
  await panel.getByRole('button',{name:'Undo last change'}).click();await panel.getByText('Original plan restored.').waitFor();
  assert.deepEqual(JSON.parse((await read())[0])[0].days,JSON.parse(before[0])[0].days);
 }else{
  // A genuinely unverified result is preview-only, but still exposes a repair.
  await help.getByRole('button',{name:'Review or enter times here'}).waitFor();
 }
});

for(const optimizeFirst of [false,true])test('manual Skip removes a flexible restaurant '+(optimizeFirst?'after an unavailable optimization':'without a route call')+', Undo preserves times',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());const page=await browser.newPage({viewport:{width:390,height:844}});page.setDefaultTimeout(10000);
 await page.clock.setFixedTime(new Date('2026-12-19T04:00:00Z'));let calls=0;
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base.origin)return r.abort();if(u.pathname==='/api/route-estimate')calls++;return u.pathname.startsWith('/api/')?r.fulfill({status:503,json:{}}):r.continue()});
 await page.addInitScript(({name,tripDate,optimizeFirst})=>{
  const make=(id,title,time,category,latitude)=>({id,title,time,category,estimate:null,place:{id:'qa-'+id,name:title,latitude,longitude:115.86}});
  const items=[make('a','Morning park','08:00–08:30','Outdoor',-31.96),make('b','Optional restaurant','','Food',-31.955),make('c','Booked museum','11:30–12:00','Reservation',-31.95),make('d','Regular gallery','15:00–16:00','Indoor',-31.945)];
  const trip={id:'manual-skip',name:'Manual skip QA',destination:name,startDate:tripDate,currency:'AUD',budget:100,transport:optimizeFirst?'Walk':'Drive',source:'manual',days:[{id:'d1',day:1,items},{id:'d2',day:2,items:[]}]};
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([trip]));localStorage.setItem('wander.trip.map-city.v1.manual-skip',JSON.stringify({destination:name,city:{name,country:'AU',lat:-31.95,lng:115.86,zone:'Australia/Perth'}}));localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',expenses:[{id:'actual',name:'Another expense',amount:700,currency:'AUD',day:'2026-12-19',category:'Other'}]}));
 },{name,tripDate,optimizeFirst});
 await page.goto(base.origin+'/trip/pip/manual-skip?view=what-if');const panel=page.getByRole('region',{name:'What If?',exact:true});
 const snapshot=()=>page.evaluate(()=>[JSON.parse(localStorage.getItem('wander.pip.itineraries.v1')),localStorage.getItem('wanderwhiz.trip.v1')]);
 const before=await snapshot();await panel.getByRole('button',{name:'How it works'}).click();await panel.getByText('Choose a scenario',{exact:true}).waitFor();await panel.getByRole('button',{name:'How it works'}).click();
 await panel.getByRole('button',{name:'Skip a stop',exact:true}).click();assert.equal(await panel.getByRole('button',{name:'Booked museum',exact:true}).count(),0);
 await panel.getByRole('button',{name:'Optional restaurant',exact:true}).click();const manual=panel.getByRole('region',{name:'Manual stop removal'});await manual.getByRole('button',{name:'Remove stop only'}).waitFor();assert.deepEqual(await snapshot(),before);assert.equal(calls,0);
 if(optimizeFirst){await manual.getByRole('button',{name:'Optimize remaining route'}).click();const comparison=panel.getByRole('region',{name:'Scenario comparison'});await comparison.getByText('Needs review',{exact:true}).waitFor();assert.equal(await comparison.getByRole('button',{name:'Use this plan'}).count(),0);assert.ok(calls>0);assert.deepEqual(await snapshot(),before);}
 const pathCalls=calls;await manual.getByRole('button',{name:'Remove stop only'}).click();await panel.getByRole('button',{name:'Undo last change'}).waitFor();const after=await snapshot();
 assert.deepEqual(after[0][0].days[0].items,before[0][0].days[0].items.filter(i=>i.id!=='b'));assert.deepEqual(after[0][0].days[1],before[0][0].days[1]);assert.equal(after[1],before[1]);assert.equal(calls,pathCalls);
 await panel.getByRole('button',{name:'Undo last change'}).click();await panel.getByText('Original plan restored.').waitFor();assert.deepEqual((await snapshot())[0][0].days,before[0][0].days);assert.equal(calls,pathCalls);
});

for(const scenario of ['Bad weather','Spend less'])test(scenario+' offers an explicit set-aside-only edit when recommendation evidence cannot be checked',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});page.setDefaultTimeout(10000);
 await page.clock.setFixedTime(new Date('2026-12-19T04:00:00Z'));
 let routeCalls=0;
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());if(url.origin!==base.origin)return route.abort();
  if(url.pathname==='/api/route-estimate')routeCalls++;
  return url.pathname.startsWith('/api/')?route.fulfill({status:503,json:{}}):route.continue();
 });
 await page.addInitScript(({name,tripDate})=>{
  const make=(id,title,time,category,latitude)=>({id,title,time,category,estimate:null,place:{id:'qa-'+id,name:title,latitude,longitude:115.86}});
  const items=[make('park','Morning park','08:00–08:30','Outdoor',-31.96),make('fixed','Booked museum','11:30–12:00','Reservation',-31.95),make('paid','Paid gallery','13:00–14:00','Indoor',-31.946),make('d','Optional gallery','15:00–16:00','Indoor',-31.945)];
  const trip={id:'manual-alternative',name:'Manual alternative QA',destination:name,startDate:tripDate,currency:'AUD',budget:100,source:'manual',accommodation:'',transport:'',destinationCity:{name,country:'AU',lat:-31.95,lng:115.86,zone:'Australia/Perth'},days:[{id:'d1',day:1,items},{id:'d2',day:2,items:[]}]};
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([trip]));localStorage.setItem('wander.trip.map-city.v1.manual-alternative',JSON.stringify({destination:name,city:{name,country:'AU',lat:-31.95,lng:115.86,zone:'Australia/Perth'}}));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',expenses:[{id:'payment',name:'Paid gallery',amount:1500,currency:'AUD',day:'2026-12-18',category:'Other',itineraryId:'manual-alternative'}]}));
 },{name,tripDate});
 const read=()=>page.evaluate(()=>({trip:JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0],ledger:localStorage.getItem('wanderwhiz.trip.v1')}));
 await page.goto(base.origin+'/trip/pip/manual-alternative?view=what-if');const panel=page.getByRole('region',{name:'What If?',exact:true});
 const before=await read();await panel.getByRole('button',{name:scenario,exact:true}).click();
 if(scenario==='Bad weather')await panel.getByRole('region',{name:'Scenario comparison'}).getByText('Needs review',{exact:true}).waitFor();
 await panel.getByText('Set a flexible stop aside instead',{exact:true}).click();
 const choices=panel.getByRole('region',{name:'Choose a flexible stop to set aside'});
 assert.equal(await choices.getByRole('button',{name:'Set aside: Booked museum'}).count(),0);
 assert.equal(await choices.getByRole('button',{name:'Set aside: Paid gallery'}).count(),0);
 const calls=routeCalls;
 const skipped=scenario==='Bad weather'?'park':'d';
 await choices.getByRole('button',{name:scenario==='Bad weather'?'Set aside: Morning park':'Set aside: Optional gallery'}).click();
 const manual=panel.getByRole('region',{name:'Manual stop removal'});
 await manual.getByText(/does not confirm that your scenario goal/).waitFor();
 assert.equal(await panel.getByRole('button',{name:'Use this plan',exact:true}).count(),0);
 assert.deepEqual(await read(),before,'explicit choice is still only a review');
 await manual.getByRole('button',{name:'Remove stop only'}).click();
 await panel.getByRole('button',{name:'Undo last change'}).waitFor();
 const after=await read();
 assert.equal(after.ledger,before.ledger);
 assert.deepEqual(after.trip.days[0].items,before.trip.days[0].items.filter(i=>i.id!==skipped));
 assert.deepEqual(after.trip.days[1],before.trip.days[1]);
 assert.deepEqual(after.trip.whatIfDeferred,[{stop:before.trip.days[0].items.find(i=>i.id===skipped),originalDate:tripDate,kind:'skip'}]);
 assert.equal(routeCalls,calls,'manual removal made no route request');
 await panel.getByRole('button',{name:'Undo last change'}).click();
 await panel.getByText('Original plan restored.').waitFor();
 assert.deepEqual(await read(),before);
});

for(const mode of ['checked','outage','fixed-conflict'])test('Sleep more keeps the selected 2h request and gives a meaningful nine-stop alternative: '+mode,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});page.setDefaultTimeout(12000);
 await page.clock.setFixedTime(new Date('2026-12-19T04:00:00Z'));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());if(url.origin!==base.origin)return route.abort();
  if(url.pathname==='/api/route-estimate'&&mode!=='outage'){
   const q=route.request().postDataJSON();return route.fulfill({json:{status:'ok',coverage:'network',region:'perth',routes:[{totalSeconds:300,arriveAt:q.date+'T09:05:00',legs:[{mode:'WALK',distance:500,geometrySource:'street_network',legGeometry:{points:line([q.origin,q.destination])}}]}]}});
  }
  return url.pathname.startsWith('/api/')?route.fulfill({status:503,json:{}}):route.continue();
 });
 await page.addInitScript(({name,tripDate,mode})=>{
  const rows=[['marais','The Marais','10:30–11:15',mode==='fixed-conflict'?'Reservation':'Sightseeing'],['market','Morning market','11:20–12:00','Outdoor'],['booking','Restaurant Émeraude La Perle','12:30–13:30','Reservation'],['gallery','Gallery','14:10–15:00','Indoor'],['cafe','Café','15:40','Food'],['walk','Afternoon walk','16:45–17:15','Outdoor'],['dinner','Restaurant H','18:30–19:30','Reservation'],['louvre','Louvre','20:20–21:05','Indoor'],['late','Late visit','23:50','Activity']];
  const items=rows.map(([id,title,time,category],i)=>({id,title,time,category,estimate:null,place:{id:'qa-'+id,name:title,latitude:-31.96+i/1000,longitude:115.86}}));
  const trip={id:'sleep-nine',name:'Nine-stop QA',destination:name,startDate:tripDate,currency:'AUD',budget:100,source:'manual',accommodation:'',transport:'Walk',destinationCity:{name,country:'AU',lat:-31.95,lng:115.86,zone:'Australia/Perth'},days:[{id:'day',day:1,items}]};
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([trip]));localStorage.setItem('wander.trip.map-city.v1.sleep-nine',JSON.stringify({destination:name,city:trip.destinationCity}));
 },{name,tripDate,mode});
 const raw=()=>page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1'));
 await page.goto(base.origin+'/trip/pip/sleep-nine?view=what-if');const panel=page.getByRole('region',{name:'What If?',exact:true});
 await panel.getByRole('button',{name:'Sleep more',exact:true}).click();const before=await raw();
 const choice=panel.getByRole('button',{name:'2 hours',exact:true});await choice.click();
 assert.equal(await choice.getAttribute('aria-pressed'),'true');
 assert.equal(await panel.getByLabel('When should the day end?').inputValue(),'flexible');
 await panel.getByLabel('When should the day end?').selectOption('custom');
 await panel.getByLabel(/Finish by/).fill('21:05');
 await panel.getByRole('button',{name:'Preview a later start'}).click();
 const review=panel.getByRole('region',{name:'Timing comparison',exact:true});
 const goal=panel.locator('[aria-label="Selected comparison goal"]');await goal.waitFor();assert.match(await goal.innerText(),/Requested start: 12:30/);
 assert.equal(await panel.getByRole('region',{name:'Choose a scenario'}).count(),0);
 assert.equal(await choice.isVisible(),false,'settings are collapsed but their selected goal stays visible');
 const summary=panel.getByText('Edit timing',{exact:true});await summary.click();await choice.waitFor();assert.equal(await choice.getAttribute('aria-pressed'),'true');await summary.click();assert.equal(await raw(),before);
 if(mode==='fixed-conflict'){
  await review.getByText(/protected stop The Marais/).waitFor();assert.equal(await review.getByRole('button',{name:'Use this plan'}).count(),0);
 }else{
  const metrics=review.getByRole('table',{name:'Plan comparison'});
  await metrics.waitFor();assert.deepEqual((await metrics.getByRole('row',{name:/^Start/}).locator('[data-comparison-value]').allTextContents()).map(s=>s.split(' · ')[0]),['10:30','12:30']);
  assert.deepEqual((await metrics.getByRole('row',{name:/^Finish/}).locator('[data-comparison-value]').allTextContents()).map(s=>s.split(' · ')[0]),['Not set','21:05']);
  assert.deepEqual(await metrics.getByRole('row',{name:/^Stops/}).locator('[data-comparison-value]').allTextContents(),['9','6']);
  if(mode==='outage')assert.deepEqual(await metrics.getByRole('row',{name:/Walk between stops/}).locator('[data-comparison-value]').allTextContents(),['Not verified','Not verified']);
  await review.getByText(/Left out:.*The Marais/).filter({visible:true}).waitFor();
  const apply=review.getByRole('button',{name:'Use this plan'});
  if(mode==='outage'){assert.equal(await apply.count(),0);await review.getByText(/preview, not a verified itinerary/).waitFor();}
  else {
   // A route-check budget can legitimately leave the new joins unverified;
   // this must be explicit, never a no-op treated as a verified result.
   if(await apply.count()){
    if(await apply.isDisabled())await review.getByRole('checkbox').check();await apply.click();await panel.getByRole('button',{name:'Undo last change'}).waitFor();
    const after=JSON.parse(await raw())[0].days[0].items;assert.equal(after[0].id,'booking');assert.equal(after[0].time,'12:30–13:30');
    await panel.getByRole('button',{name:'Undo last change'}).click();await panel.getByText('Original plan restored.').waitFor();assert.deepEqual(JSON.parse(await raw()),JSON.parse(before));
   }else await review.getByText(/preview, not a verified itinerary/).waitFor();
  }
 }
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(process.env.WHATIF_QA_SCREENSHOT&&mode==='outage'){
  await page.evaluate(()=>(document.activeElement?.blur(),window.scrollTo(0,0)));
  await page.screenshot({path:process.env.WHATIF_QA_SCREENSHOT,fullPage:true,animations:'disabled'});
  await review.evaluate(el=>{el.scrollIntoView({block:'start'});window.scrollBy(0,-80);});
  await page.screenshot({path:process.env.WHATIF_QA_SCREENSHOT.replace('.png','-viewport.png'),animations:'disabled'});
 }
});
