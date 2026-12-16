const test=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
const date='2026-12-18';
for(const [width,outcome] of [[390,'ready'],[1440,'ready'],[390,'unavailable'],[390,'unchanged']])test('Walk Less compares verified paths without writing before review at '+width+' ('+outcome+')',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},timezoneId:'Australia/Perth'});
 await page.clock.setFixedTime(new Date('2026-12-16T01:00:00Z'));
 const calls=[];
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==base.origin)return route.abort();
  if(url.pathname==='/api/route-estimate'){
   const input=route.request().postDataJSON();calls.push(input);
   if(outcome==='unavailable')return route.fulfill({json:{status:'not_covered',routes:[]}});
   const key=[input.origin,input.destination].map(p=>'abcde'[Math.round((p[0]+32)*100)]).join('');
   const metres=outcome==='unchanged'?1000:({ac:800,cb:800,bd:600,dc:400,ce:500}[key]??1000);
   return route.fulfill({json:{status:'ok',coverage:'network',region:'perth',routes:[{totalSeconds:300,arriveAt:date+'T09:05:00+08:00',legs:[{mode:'WALK',distance:metres,geometrySource:'street_network',legGeometry:{points:'??AA'}}]}]}});
  }
  return url.pathname.startsWith('/api/')?route.fulfill({status:503,json:{}}):route.continue();
 });
 await page.addInitScript(date=>{
  const names=['Fixed first','Flexible B','Flexible C','Flexible D','Fixed last'];
  const destination='Perth, Australia';
  const items=names.map((title,i)=>({id:'p'+i,title,time:'0'+(i+5)+':00–0'+(i+5)+':30',category:i===0||i===4?'Reservation':'Activity',estimate:12,place:{id:'poi-'+i,name:title,latitude:-32+i/100,longitude:115}}));
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([
   {id:'walk',name:'Perth walks',destination,startDate:date,currency:'AUD',budget:120,source:'manual',days:[{id:'d',day:1,items}]},
   {id:'other',name:'Other trip',destination,startDate:date,currency:'AUD',budget:22,source:'manual',days:[{id:'d',day:1,items:[]}]}
  ]));
  localStorage.setItem('wander.trip.map-city.v1.walk',JSON.stringify({destination,city:{name:destination,country:'AU',lat:-31.95,lng:115.86,zone:'Australia/Perth'}}));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',expenses:[{id:'r',name:'Coffee',amount:500,currency:'AUD',day:date,itineraryId:'walk',category:'Food'}]}));
 },date);
 const read=()=>page.evaluate(()=>({trips:JSON.parse(localStorage.getItem('wander.pip.itineraries.v1')),ledger:localStorage.getItem('wanderwhiz.trip.v1')}));
 await page.goto(base.origin+'/trip/pip/walk?view=what-if');
 const panel=page.getByRole('region',{name:'What If'});
 const before=await read();
 await panel.getByRole('checkbox',{name:'Walk Less'}).check();
 assert.equal(await panel.getByRole('checkbox',{name:/Fixed (first|last)/}).count(),0);
 for(const stop of ['Flexible B','Flexible C','Flexible D'])await panel.getByRole('checkbox',{name:new RegExp(stop)}).check();
 await panel.getByRole('button',{name:'Compare this day'}).click();
 const review=panel.getByRole('region',{name:'Walking comparison'});
 if(outcome==='unavailable'){
  await review.getByText(/could not verify all paths/).waitFor();
  assert.equal(calls.length,1);
  assert.equal(await review.getByRole('button',{name:'Apply this walking order'}).count(),0);
  assert.deepEqual(await read(),before);
  return;
 }
 await review.getByRole('heading',{name:'Compare walking routes'}).waitFor();
 assert.equal(calls.length,9);
 assert.ok(calls.every(q=>q.mode==='walk'&&q.time==='09:00'&&q.date===date));
 if(outcome==='unchanged'){
  await review.getByText(/None of the checked orders cut walking distance/).waitFor();
  assert.equal(await review.getByText(/4\.00 km/).count(),2);
  await review.getByRole('heading',{name:'Best checked alternative'}).waitFor();
  assert.equal(await review.getByRole('button',{name:'Apply this walking order'}).count(),0);
  assert.deepEqual(await read(),before);
  return;
 }
 await review.getByText(/4\.00 km/).waitFor();
 await review.getByText(/3\.20 km/).waitFor();
 await review.getByText(/2\.50 km/).waitFor();
 await review.getByText(/Opening hours and costs are unknown/).waitFor();
 assert.deepEqual(await read(),before);
 await review.getByRole('button',{name:'Apply this walking order'}).click();
 const changed=await read();
 assert.deepEqual(changed.trips[0].days[0].items.map(i=>i.id),['p0','p1','p3','p2','p4']);
 assert.deepEqual(changed.trips[0].days[0].items[0],before.trips[0].days[0].items[0]);
 assert.deepEqual(changed.trips[0].days[0].items[4],before.trips[0].days[0].items[4]);
 assert.deepEqual(changed.trips[1],before.trips[1]);
 assert.equal(changed.ledger,before.ledger);
 await panel.getByRole('button',{name:'Undo last change'}).click();
 await panel.getByText('Original stop order restored.').waitFor();
 assert.deepEqual((await read()).trips[0].days,before.trips[0].days);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});
