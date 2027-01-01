const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
const key='wander.pip.itineraries.v1';
const cities=[
 {name:'Paris',country:'France',country_code:'FR',timezone:'Europe/Paris',latitude:48.8566,longitude:2.3522,width:1440,museum:'Louvre',long:'Disneyland Paris'},
 {name:'Tokyo',country:'Japan',country_code:'JP',timezone:'Asia/Tokyo',latitude:35.6762,longitude:139.6503,width:390,museum:'Tokyo Museum',long:'Tokyo Disneyland'}
];
for(const c of cities)test('Make a Trip uses reviewable safe named times in '+c.name,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:c.width,height:900},reducedMotion:'reduce',hasTouch:c.width===390,isMobile:c.width===390});p.setDefaultTimeout(15000);
 const calls=[];
 await p.addInitScript(c=>{if(localStorage.getItem('wanderwhiz.trip.v1'))return;
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',currencyManual:true,saved:[{id:'long',kind:'attraction',name:c.long,latitude:c.latitude+.03,longitude:c.longitude}]}));
 },c);
 const listing=(id,name,kind,hours,offset=0)=>({id,name,kind,hours,latitude:c.latitude+offset,longitude:c.longitude,source:'Synthetic listed hours'});
 await p.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='geocoding-api.open-meteo.com')return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{results:[{...c,id:12345}]}});
  if(u.origin!==base.origin)return r.abort();
  if(u.pathname==='/api/discover'){
   calls.push(u.searchParams.get('type'));
   const food=u.searchParams.get('type')==='restaurants';
   return r.fulfill({json:{places:food?[
    listing('b','Breakfast Cafe','cafe','Mo-Su 07:00-11:30'),listing('l','Lunch Cafe','restaurant','Mo-Su 12:00-14:00',.0002),listing('d','Dinner Cafe','restaurant','Mo-Su 17:00-21:00',.0003)
   ]:[
    listing('short','Short-window museum','museum','Mo-Su 10:00-10:35',.0001),
    listing('museum',c.museum,'museum','Mo-Su 10:00-17:00',.00015),
    listing('long',c.long,'theme park','Mo-Su 10:00-20:00',.03),
    listing('garden','Nearby garden','park',undefined,.00025)
   ]}});
  }
  if(u.pathname==='/api/events')return r.fulfill({json:{events:[],holidays:[]}});
  if(u.pathname.startsWith('/api/'))return r.fulfill({status:503,json:{}});
  return r.continue();
 });
 await p.goto(base.origin+'/trip#trip-starter');
 const f=p.getByRole('form',{name:'Create a starter itinerary'});
 await f.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
 await f.getByLabel('Destination',{exact:true}).fill(c.name+', '+c.country);
 await f.getByLabel('Start date',{exact:true}).fill('2031-05-12');
 await f.getByLabel('Days',{exact:true}).fill('1');
 await f.getByRole('button',{name:'Draft with Pip',exact:true}).click();
 const dialog=p.getByRole('dialog',{name:'Plan the open time'});await dialog.getByRole('heading',{name:'Review your draft'}).waitFor();
 await dialog.getByText(c.museum,{exact:true}).waitFor();
 assert.match(await dialog.innerText(),/Estimated visit|Estimated duration/);
 assert.match(await dialog.innerText(),/Listed weekly hours fit/);
 assert.match(await dialog.innerText(),/planning buffer \(route unknown\)|Opening hours unknown/);
 const selected=dialog.getByRole('checkbox').locator('..').locator('strong');
 const names=await selected.allTextContents();
 assert.ok(!names.includes('Short-window museum'),'do not assign a visit beyond listed closing');
 assert.ok(!names.includes(c.long),'do not cram a long park into a regular slot');
 await dialog.getByRole('region',{name:'Consider another time or day'}).getByText(c.long,{exact:true}).waitFor();
 assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]'),key),[]);
 assert.ok(await p.evaluate(()=>{const d=document.querySelector('dialog[open]');return d&&d.getBoundingClientRect().width<=innerWidth&&d.scrollWidth<=d.clientWidth;}));
 if(process.env.INITIAL_PIP_PROOF){
  const name=process.env.INITIAL_PIP_PROOF+'/initial-fill-'+c.name.toLowerCase()+'-'+c.width;
  await p.screenshot({path:name+'.png',animations:'disabled'});
  await dialog.getByRole('region',{name:'Consider another time or day'}).scrollIntoViewIfNeeded();
  await p.screenshot({path:name+'-deferred.png',animations:'disabled'});
 }
 await dialog.getByRole('button',{name:/Add \d+ selected to draft/}).click();
 assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]'),key),[]);
 await p.getByRole('button',{name:'Save to My Trip',exact:true}).click();await p.waitForURL('**/trip/pip/*');
 const [saved]=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 const museum=saved.days[0].items.find(s=>s.title===c.museum);
 assert.ok(museum&&/^\d{2}:\d{2}–\d{2}:\d{2}$/.test(museum.time),'explicitly accepted estimated time range is retained');
 assert.ok(saved.days[0].items.every(s=>s.title!=='Short-window museum'&&s.title!==c.long));
 assert.equal(saved.destinationCity.zone,c.timezone);
 assert.equal(calls.length,2,'no additional place or route searches');
});
