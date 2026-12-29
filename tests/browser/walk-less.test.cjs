const test=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
const date='2026-12-18';
function encodedShape(from,to){
 let out='',previous=[0,0];
 for(const point of [from,[(from[0]+to[0])/2,from[1]+.001],to])point.forEach((value,i)=>{
  const next=Math.round(value*1e5),delta=next-previous[i];previous[i]=next;
  let n=delta<0?-delta*2-1:delta*2;
  while(n>=32){out+=String.fromCharCode(63+32+(n%32));n=Math.floor(n/32);}
  out+=String.fromCharCode(63+n);
 });
 return out;
}
const cities={
 perth:{destination:'Perth, Australia',country:'AU',region:'perth',lat:-32,lng:115,zone:'Australia/Perth'},
 tokyo:{destination:'Tokyo, Japan',country:'JP',region:'tokyo',lat:35.65,lng:139.69,zone:'Asia/Tokyo'},
 helsinki:{destination:'Helsinki, Finland',country:'FI',region:'helsinki',lat:60.15,lng:24.94,zone:'Europe/Helsinki'},
 singapore:{destination:'Singapore, Singapore',country:'SG',region:'singapore',lat:1.25,lng:103.84,zone:'Asia/Singapore'},
};
for(const [width,outcome,city] of [[320,'ready',cities.perth],[1440,'ready',cities.tokyo],[390,'unavailable',cities.singapore],[390,'unchanged',cities.helsinki],[390,'partial',cities.helsinki],[390,'locked',cities.tokyo],[390,'stale',cities.perth]])test('Walk Less compares verified paths without writing before review at '+width+' ('+outcome+')',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},timezoneId:city.zone});
 await page.clock.setFixedTime(new Date('2026-12-16T01:00:00Z'));
 const calls=[];
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==base.origin)return route.abort();
  if(url.pathname==='/api/route-estimate'){
   if(route.request().method()==='GET')return route.fulfill({json:{version:1,regions:[{bounds:null,modes:['walk']}]}});
   const input=route.request().postDataJSON();calls.push(input);
   if(outcome==='unavailable')return route.fulfill({json:{status:'not_covered',routes:[]}});
   const key=[input.origin,input.destination].map(p=>'abcde'[Math.round((p[0]-city.lat)*100)]).join('');
   if(outcome==='partial'&&key==='ac')return route.fulfill({status:503,json:{status:'not_covered',routes:[]}});
   const metres=outcome==='unchanged'?1000:({ac:800,cb:800,bd:600,dc:400,ce:500}[key]??1000);
   return route.fulfill({json:{status:'ok',coverage:'network',region:city.region,routes:[{totalSeconds:300,arriveAt:date+'T09:05:00+08:00',legs:[{mode:'WALK',distance:metres,geometrySource:'street_network',legGeometry:{points:encodedShape(input.origin,input.destination)}}]}]}});
  }
  return url.pathname.startsWith('/api/')?route.fulfill({status:503,json:{}}):route.continue();
 });
 await page.addInitScript(({date,city})=>{
  if(sessionStorage.getItem('walk-fixture'))return;sessionStorage.setItem('walk-fixture','ok');
  const names=['Fixed first','Flexible B','Flexible C','Flexible D','Fixed last'];
  const {destination,country,lat,lng,zone}=city;
  const items=names.map((title,i)=>({id:'p'+i,title,time:'0'+(i+5)+':00–0'+(i+5)+':30',category:i===0||i===4?'Reservation':'Activity',estimate:12,place:{id:'poi-'+i,name:title,latitude:lat+i/100,longitude:lng}}));
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([
   {id:'walk',name:'City walks',destination,startDate:date,currency:'AUD',budget:120,source:'manual',days:[{id:'d',day:1,items},{id:'d2',day:2,items:[]}]},
   {id:'other',name:'Other trip',destination,startDate:date,currency:'AUD',budget:22,source:'manual',days:[{id:'d',day:1,items:[]}]}
  ]));
  localStorage.setItem('wander.trip.map-city.v1.walk',JSON.stringify({destination,city:{name:destination,country,lat,lng,zone}}));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',expenses:[{id:'r',name:'Coffee',amount:500,currency:'AUD',day:date,itineraryId:'walk',category:'Food'}]}));
 },{date,city});
 const read=()=>page.evaluate(()=>({trips:JSON.parse(localStorage.getItem('wander.pip.itineraries.v1')),ledger:localStorage.getItem('wanderwhiz.trip.v1')}));
 await page.goto(base.origin+'/trip/pip/walk?view=what-if');
 const panel=page.getByRole('region',{name:'What If'});
 const before=await read();
 const scenarios=panel.getByRole('region',{name:'Choose a scenario'});
 await scenarios.getByRole('heading',{name:'What would you like to change today?',exact:true}).waitFor();
 const walk=scenarios.getByRole('button',{name:'Walk less',exact:true});
 await walk.waitFor();
 assert.deepEqual(await scenarios.getByRole('button').count(),6);
 assert.equal(await panel.getByRole('button',{name:'Compare this day'}).count(),0,'initial page must not show settings');
 assert.equal(await panel.getByRole('list',{name:'Original Plan activity order'}).count(),0);
 assert.equal(calls.length,0,'opening What If must not fetch walking legs');
 const columns=()=>page.locator('.ww-what-if-scenarios').evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(' ').length);
 assert.equal(await columns(),width===1440?6:2);
 if(width===320){
  await page.setViewportSize({width:844,height:390});
  assert.equal(await columns(),2,'mobile landscape still uses two scenario columns');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.setViewportSize({width,height:900});
  await walk.focus();await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>(document.activeElement.getAttribute('aria-label')||document.activeElement.textContent)),'Walk less');
  await panel.getByRole('button',{name:'Back to scenarios'}).press('Enter');
  assert.equal(await page.evaluate(()=>(document.activeElement.getAttribute('aria-label')||document.activeElement.textContent)),'Walk less');
  assert.deepEqual(await read(),before);
 }
 if(width===1440){
  const nav=page.getByRole('navigation',{name:'Trip workspace'});
  await nav.getByRole('link',{name:'My Plan',exact:true}).click();
  await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
  await page.getByRole('button',{name:'Walk',exact:true}).click();
  await page.getByRole('button',{name:'Show route',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.ww-route-estimate-card')?.textContent?.includes('4.0'));
  assert.equal(calls.length,4);
  await nav.getByRole('link',{name:'What If',exact:true}).click();
  assert.equal(calls.length,4,'opening What If does not make more route requests');
 }
 await walk.click();
 assert.equal(await panel.getByRole('checkbox',{name:/Fixed (first|last)/}).count(),0);
 const review=panel.getByRole('region',{name:'Walking comparison'});
 if(outcome==='locked'){
  await review.getByRole('heading',{name:'Compare walking routes'}).waitFor();
  const initialCalls=calls.length;
  await review.getByRole('button',{name:'Change which stops stay fixed'}).click();
  await panel.getByText('Keep other stops fixed',{exact:false}).click();
  await panel.getByRole('checkbox',{name:/Flexible C/}).check();
  await panel.getByRole('button',{name:'Compare this day'}).click();
  await review.getByText(/needs at least four stops/).waitFor();
  assert.equal(calls.length,initialCalls);
  assert.deepEqual(await read(),before);
  return;
 }
 if(outcome==='unavailable'){
  await review.getByText(/couldn’t verify a shorter walk/).waitFor();
  assert.equal(calls.length,1);
  assert.equal(await review.getByRole('button',{name:'Use this plan'}).count(),0);
  assert.deepEqual(await read(),before);
  return;
 }
 await review.getByRole('heading',{name:outcome==='unchanged'?'Keep your original plan':'Compare walking routes'}).waitFor();
 const expectedCalls=outcome==='partial'?8:9;
 assert.equal(new Set(calls.map(q=>JSON.stringify([q.origin,q.destination]))).size,expectedCalls);
 assert.ok(calls.every(q=>q.mode==='walk'&&q.time==='09:00'&&q.date===date));
 if(outcome==='unchanged'){
  await review.getByText(/None of the checked orders cut walking distance/).waitFor();
  assert.equal(await review.getByText(/4\.00 km/).count(),1);
  assert.equal(await review.getByRole('button',{name:'Use this plan'}).count(),0);
  assert.deepEqual(await read(),before);
  return;
 }
 await review.getByText('Whole day · All scheduled walking legs checked.',{exact:true}).waitFor();
 assert.equal(await review.getByText(/Section only/).count(),0);
 await review.getByText(/4\.00 km/).waitFor();
 assert.equal(await review.getByRole('list',{name:'Original Plan activity order'}).count(),0);
 assert.equal(await review.getByRole('group',{name:'Map plan'}).count(),0);
 assert.match(await review.getByRole('list',{name:'Suggested stop changes'}).innerText(),/Flexible D[\s\S]*Flexible C/);
 await review.getByText('View details',{exact:true}).click();
 if(outcome==='partial')await review.getByText(/1 alternative was skipped/).waitFor();
 else await review.getByText(/3\.20 km/).waitFor();
 await review.getByText('2.50 km',{exact:true}).waitFor();
 await review.getByText(/Opening hours and new prices are unverified/).waitFor();
 const original=review.getByRole('list',{name:'Original Plan activity order'});
 const proposed=review.getByRole('list',{name:'Suggested Plan activity order'});
 assert.equal(await original.getByRole('listitem').count(),5);
 assert.equal(await proposed.getByRole('listitem').count(),5);
 assert.equal(await proposed.locator('[data-changed=true]').count(),2);
 assert.match(await proposed.innerText(),/Flexible D[\s\S]*07:00–07:30 · was 08:00–08:30[\s\S]*Flexible C/);
 assert.deepEqual(await read(),before);
 if(outcome==='stale'){
  await page.evaluate(()=>{
   const key='wander.pip.itineraries.v1',trips=JSON.parse(localStorage.getItem(key));
   trips[0].budget=200;localStorage.setItem(key,JSON.stringify(trips));
  });
  await review.getByRole('button',{name:'Use this plan'}).click();
  await panel.getByRole('alert').filter({hasText:'trip changed'}).waitFor();
  assert.deepEqual((await read()).trips[0].days,before.trips[0].days);
  return;
 }
 if(process.env.WALK_LAB_SCREENSHOTS)await review.screenshot({path:process.env.WALK_LAB_SCREENSHOTS+'/compare-'+width+'.png'});
 const callsBeforeMap=calls.length;
 await review.getByText('Compare on map',{exact:true}).click();
 await review.locator('path.ww-route-line-walk[d^=M]').first().waitFor({state:outcome==='partial'?'attached':'visible'});
 await review.getByRole('group',{name:'Map plan'}).getByRole('button',{name:'Suggested Plan'}).click();
 await review.locator('path.ww-route-line-walk[d^=M]').first().waitFor({state:outcome==='partial'?'attached':'visible'});
 assert.equal(calls.length,callsBeforeMap,'map must reuse the checked geometry');
 if(process.env.WALK_LAB_SCREENSHOTS)await review.screenshot({path:process.env.WALK_LAB_SCREENSHOTS+'/map-'+width+'.png'});
 if(width===320){
  await review.getByRole('button',{name:'Keep original'}).click();
  await panel.getByText('Original plan kept.',{exact:true}).waitFor();
  assert.deepEqual(await read(),before);
  await panel.getByRole('button',{name:'Compare this day'}).click();
  await review.getByRole('heading',{name:'Compare walking routes'}).waitFor();
  assert.equal(calls.length,callsBeforeMap);
 }
 await review.getByRole('button',{name:'Use this plan'}).click();
 const changed=await read();
 assert.deepEqual(changed.trips[0].days[0].items.map(i=>i.id),['p0','p1','p3','p2','p4']);
 assert.deepEqual(changed.trips[0].days[0].items[0],before.trips[0].days[0].items[0]);
 assert.deepEqual(changed.trips[0].days[0].items[4],before.trips[0].days[0].items[4]);
 assert.deepEqual(changed.trips[1],before.trips[1]);
 assert.equal(changed.ledger,before.ledger);
 const dayPicker=panel.getByLabel('Day to compare');
 await dayPicker.selectOption('1');
 assert.equal(await panel.getByRole('button',{name:'Undo last change'}).count(),0,'day two must not offer undo for day one');
 assert.equal(await panel.getByText('My Plan is updated.',{exact:false}).count(),0,'save status belongs to the changed day');
 assert.deepEqual(await read(),changed);
 await dayPicker.selectOption('0');
 await panel.getByRole('button',{name:'Undo last change'}).waitFor();
 const nav=page.getByRole('navigation',{name:'Trip workspace'});
 await nav.getByRole('link',{name:'My Plan',exact:true}).click();
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Day',exact:true}).click();
 await page.getByRole('region',{name:'Schedule',exact:true}).waitFor();
 assert.match(await page.getByRole('region',{name:'Schedule',exact:true}).innerText(),/Flexible B[\s\S]*Flexible D[\s\S]*Flexible C/);
 await nav.getByRole('link',{name:'What If',exact:true}).click();
 await panel.getByRole('button',{name:'Undo last change'}).click();
 await panel.getByText('Original stop order restored.').waitFor();
 assert.deepEqual((await read()).trips[0].days,before.trips[0].days);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

for(const width of [390,768])test('Sleep More compares presets and custom times without writing at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:844},timezoneId:'Australia/Perth'});
 await page.clock.setFixedTime(new Date('2026-12-16T01:00:00Z'));
 let routeCalls=0;
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==base.origin)return route.abort();
  if(url.pathname==='/api/route-estimate')routeCalls++;
  return url.pathname.startsWith('/api/')?route.fulfill({status:503,json:{}}):route.continue();
 });
 await page.addInitScript(()=>{
  const destination='Perth, Australia';
  const items=[
   {id:'morning',title:'Breakfast walk',time:'08:00–08:30',category:'Activity',place:{id:'a',name:'Breakfast walk',latitude:-31.95,longitude:115.86}},
   {id:'museum',title:'Museum booking',time:'11:00–11:30',category:'Reservation',place:{id:'b',name:'Museum booking',latitude:-31.94,longitude:115.86}},
  ];
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'sleep',name:'Perth weekend',destination,startDate:'2026-12-22',currency:'AUD',budget:80,source:'manual',days:[{id:'d',day:1,items},{id:'late',day:2,items:[{...items[0],id:'late-start',time:'23:30–23:50'}]}]}]));
  localStorage.setItem('wander.trip.map-city.v1.sleep',JSON.stringify({destination,city:{name:destination,country:'AU',lat:-31.95,lng:115.86,zone:'Australia/Perth'}}));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',expenses:[]}));
 });
 const read=()=>page.evaluate(()=>['wander.pip.itineraries.v1','wanderwhiz.trip.v1'].map(key=>localStorage.getItem(key)));
 await page.goto(base.origin+'/trip/pip/sleep?view=what-if');
 const panel=page.getByRole('region',{name:'What If'});
 await panel.getByRole('button',{name:'Sleep more',exact:true}).click();
 const preview=panel.getByRole('button',{name:'Preview a later start'});
 const comparison=panel.getByRole('region',{name:'Timing comparison'});
 const before=await read();
 await panel.getByRole('button',{name:'30 min',exact:true}).waitFor();
 assert.equal(await preview.count(),1,'explicit preview follows the preset and finish-time choice');
 // A valid saved finish now enables the deliberate, non-writing one-hour default.
 assert.equal(await panel.getByRole('button',{name:'1 hour',exact:true}).getAttribute('aria-pressed'),'true');
 assert.equal(await preview.isEnabled(),true);
 assert.equal(routeCalls,0,'showing a default must not automatically call the routing provider');
 assert.deepEqual(await read(),before,'showing a default must not write the original plan');
 assert.equal(await panel.getByLabel('Start no earlier than (local time)').count(),0);
 assert.equal(await panel.getByRole('checkbox',{name:/Museum booking/}).count(),0);
 await panel.getByRole('button',{name:'1 hour',exact:true}).click();
 await preview.click();
 const schedule= comparison.getByText('Suggested itinerary',{exact:true});
 await schedule.waitFor();
 assert.equal(await schedule.evaluate(el=>el.parentElement.open),false,'schedule details are collapsed until requested');await schedule.click();
 await comparison.getByRole('region',{name:'Suggested stops'}).getByText('Breakfast walk · 09:00–09:30',{exact:true}).waitFor();
 await comparison.getByText('Schedule and calculation details',{exact:true}).click();
 await comparison.getByText('08:00–08:30 · Breakfast walk',{exact:true}).waitFor();
 assert.equal(await comparison.getByRole('button',{name:'Use this plan'}).count(),0);
 await comparison.getByRole('button',{name:'Adjust preferences',exact:true}).click();
 await panel.getByRole('button',{name:'Custom',exact:true}).click();
 await panel.getByLabel('Start no earlier than (local time)').fill('10:15');
 await preview.click();
 await schedule.waitFor();
 assert.equal(await schedule.evaluate(el=>el.parentElement.open),false,'new comparison keeps schedule details collapsed');await schedule.click();
 await comparison.getByRole('region',{name:'Suggested stops'}).getByText('Breakfast walk · 10:15–10:45',{exact:true}).waitFor();
 await comparison.getByRole('button',{name:'Adjust preferences',exact:true}).click();
 await panel.getByLabel('Start no earlier than (local time)').fill('11:01');
 await preview.click();
 await comparison.getByText(/fixed|booking|protected plans/i).first().waitFor();
 await panel.getByLabel('Day to compare').selectOption('1');
 for(const name of ['30 min','1 hour','2 hours'])assert.equal(await panel.getByRole('button',{name,exact:true}).isDisabled(),true);
 assert.equal(await panel.getByRole('button',{name:'Custom',exact:true}).isEnabled(),true);
 await panel.getByRole('button',{name:'Custom',exact:true}).click();
 assert.equal(await preview.isDisabled(),true);
 await panel.getByRole('button',{name:'Back to scenarios'}).click();
 await panel.getByRole('button',{name:'Sleep more',exact:true}).waitFor();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert.ok(routeCalls>0,'a forecast-free timing comparison still checks available walking legs');
 assert.deepEqual(await read(),before);
});
