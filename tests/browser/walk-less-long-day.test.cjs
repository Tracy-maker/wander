const test=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));

test('ten-stop Walk less checks only the labeled segment; keep, apply and undo preserve the rest',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844},timezoneId:'Australia/Perth',hasTouch:true});
 const date='2026-12-22',destination='Perth, Australia';
 await page.clock.setFixedTime(new Date('2026-12-16T01:00:00Z'));
 const calls=[];
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==base.origin)return route.abort();
  if(url.pathname!=='/api/route-estimate')return url.pathname.startsWith('/api/')?route.fulfill({status:503,json:{}}):route.continue();
  if(route.request().method()==='GET')return route.fulfill({json:{version:1,regions:[{bounds:null,modes:['walk']}]}});
  const {origin,destination,mode}=route.request().postDataJSON();
  calls.push([origin,destination,mode]);
  const diff=Math.abs(Math.round((origin[0]-destination[0])*100));
  return route.fulfill({json:{status:'ok',coverage:'network',region:'perth',routes:[{
   totalSeconds:diff*60,arriveAt:date+'T09:05:00+08:00',legs:[{mode:'WALK',distance:diff*400,
    geometrySource:'street_network',legGeometry:{points:'??AA'}}],
  }]}});
 });
 await page.addInitScript(({destination,date})=>{
  const items=Array.from({length:10},(_,i)=>{
   const hour=String(i+5).padStart(2,'0'),idx=i===6?7:i===7?6:i;
   return {id:'stop-'+i,title:i===2?'Lodging stop':i===3?'Prepaid reservation':'Place '+(i+1),time:hour+':00–'+hour+':30',
    category:i===2?'Accommodation':'Activity',estimate:null,place:{id:'poi-'+i,name:'Place '+(i+1),latitude:-32+idx/100,longitude:115}};
  });
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'long-walk',name:'Long trip',destination,currency:'AUD',
   source:'manual',startDate:date,budget:80,days:[{id:'date',day:1,items},{id:'later',day:2,items:[]}]}]));
  localStorage.setItem('wander.trip.map-city.v1.long-walk',JSON.stringify({destination,city:{name:destination,country:'AU',lat:-32,lng:115,zone:'Australia/Perth'}}));
 },{destination,date});
 const open=()=>page.getByRole('region',{name:'What If'}).getByRole('button',{name:'Walk less',exact:true});
 const panel=page.getByRole('region',{name:'What If'});
 const compare=panel.getByRole('region',{name:'Walking comparison'});
 const stored=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0].days);
 await page.goto(base.origin+'/trip/pip/long-walk?view=what-if');
 const before=await stored();
 await open().click();
 await compare.getByText(/Section only · Checked stops 6–9 only/).waitFor();
 assert.equal(await compare.getByText(/Whole day/).count(),0);
 assert.ok(calls.length<=12);
 assert.ok(calls.every(q=>q.at(2)==='walk'));
 await compare.getByText('2.00 km',{exact:true}).waitFor();
 await compare.getByText('1.20 km',{exact:true}).waitFor();
 await compare.getByRole('button',{name:'Keep original',exact:true}).click();
 assert.deepEqual(await stored(),before);
 await panel.getByRole('button',{name:'Compare this day',exact:true}).click();
 await compare.getByText(/Checked stops 6–9 only/).waitFor();
 await compare.getByRole('button',{name:'Apply changes',exact:true}).click();
 const next=await stored();
 assert.equal(next[0].items[6].id,'stop-7');
 assert.equal(next[0].items[7].id,'stop-6');
 assert.deepEqual(next[0].items.filter((_,i)=>i!==6&&i!==7),before[0].items.filter((_,i)=>i!==6&&i!==7));
 assert.deepEqual(next[1],before[1]);
 await panel.getByRole('button',{name:'Undo last change',exact:true}).click();
 await panel.getByText('Original stop order restored.',{exact:true}).waitFor();
 assert.deepEqual(await stored(),before);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});
