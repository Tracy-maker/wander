const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
test('My Journeys caps new active trips at three without discarding any saved trip',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:850},reducedMotion:'reduce'});
 await page.clock.setFixedTime(new Date('2027-01-15T00:00:00Z'));
 const key='wander.pip.itineraries.v1';
 const trips=['Perth, Australia','Tokyo, Japan','Melbourne, Australia'].map((destination,i)=>({
  id:'journey-'+i,name:'Trip '+i,destination,startDate:'2027-0'+(i+2)+'-10',currency:'AUD',budget:0,source:'manual',days:[{id:'d1',day:1,items:[]}]
 }));
 await page.addInitScript(({key,trips})=>{
  if(!localStorage.getItem(key)){
   localStorage.setItem(key,JSON.stringify(trips));
   localStorage.setItem('wander.trip.lifecycle.v1.journey-0',JSON.stringify({stage:'traveling'}));
  }
 },{key,trips});
 await page.route('**/*',r=>new URL(r.request().url()).origin===base.origin&&!r.request().url().includes('/api/')?r.continue():r.abort());
 await page.goto(base.origin+'/trip');
 const shelf=page.getByRole('region',{name:'Saved itineraries'});
 const status=shelf.getByText('In progress',{exact:true});
 await status.waitFor();
 const head=await status.locator('..').boundingBox();
 const badge=await status.boundingBox();
 assert.ok(head.x+head.width-(badge.x+badge.width)<3,'status badge stays at right');
 assert.equal(await page.getByRole('link',{name:'Add a trip',exact:true}).count(),0);
 await page.getByText(/Archive one in My Journeys/).waitFor();
 assert.equal(await page.getByRole('link',{name:'Make a trip',exact:true}).count(),0);
 await page.goto(base.origin+'/trip#trip-starter');
 await page.getByRole('heading',{name:'Trip limit reached'}).waitFor();
 assert.equal(await page.getByRole('form',{name:'Create a starter itinerary'}).count(),0);
 await shelf.getByRole('link',{name:/Trip 1$/}).click();
 await page.getByRole('link',{name:'Overview',exact:true}).click();
 await page.getByRole('button',{name:'Archive trip',exact:true}).click();
 await page.getByRole('button',{name:'Confirm archive',exact:true}).click();
 await page.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'My Memories',exact:true}).click();
 await page.getByRole('region',{name:'Trip summary'}).waitFor();
 await page.goto(base.origin+'/trip');
 await page.getByText('Archived trips (1)',{exact:true}).click();
 await page.getByRole('region',{name:'Archived itineraries'}).getByRole('link',{name:/Trip 1$/}).waitFor();
 await page.getByRole('link',{name:'Make a trip',exact:true}).click();
 await page.getByRole('form',{name:'Create a starter itinerary'}).waitFor();
 assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),trips);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

for(const width of [390,1440])test('legacy journeys and history have a three-row scroll viewport at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
 await page.clock.setFixedTime(new Date('2027-01-15T00:00:00Z'));
 await page.route('**/*',r=>new URL(r.request().url()).origin===base.origin&&!r.request().url().includes('/api/')?r.continue():r.abort());
 await page.addInitScript(()=>{
  const plans=Array.from({length:8},(_,i)=>({id:'scroll-'+i,name:'Scroll trip '+i,destination:'Perth, Australia',startDate:(i<4?'2027-02-':'2026-12-')+String(i+10),currency:'AUD',budget:0,source:'manual',days:[{id:'day',day:1,items:[]}]}));
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify(plans));
 });
 await page.goto(base.origin+'/trip');
 await page.getByRole('status').filter({hasText:'4 past trips have moved to your trip history'}).waitFor();
 const assertScroll=async(label)=>{
  const viewport=page.getByRole('region',{name:label,exact:true});
  await viewport.waitFor();
  await page.waitForFunction(label=>{
   const el=document.querySelector('[aria-label="'+label+'"]');
   if(!el)return false;
   const rows=el.querySelectorAll('[data-scroll-item]');
   return rows.length===4&&el.scrollHeight>el.clientHeight+1&&rows[3].getBoundingClientRect().top>=el.getBoundingClientRect().bottom-2;
  },label);
  await viewport.evaluate(el=>{el.scrollTop=el.scrollHeight;});
  assert.ok(await viewport.evaluate(el=>{const row=el.querySelectorAll('[data-scroll-item]')[3],r=row.getBoundingClientRect();return el.scrollTop>0&&r.bottom<=el.getBoundingClientRect().bottom+3;}));
 };
 await assertScroll('Saved trips list');
 await page.getByRole('button',{name:'View history',exact:true}).click();
 await assertScroll('Archived trips list');
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1')).length),8);
 assert.equal(await page.getByRole('link',{name:'Make a trip',exact:true}).count(),0);
});

test('history date restoration rechecks capacity and canceling permanent deletion keeps records',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:850},reducedMotion:'reduce'});
 await page.clock.setFixedTime(new Date('2027-01-15T00:00:00Z'));
 const key='wander.pip.itineraries.v1',past='past-restore';
 await page.route('**/*',r=>new URL(r.request().url()).origin===base.origin&&!r.request().url().includes('/api/')?r.continue():r.abort());
 await page.addInitScript(({key,past})=>{
  if(localStorage.getItem(key))return;
  const rows=[past,'active-a','active-b','active-c'].map((id,i)=>({id,name:id,destination:'Perth, Australia',startDate:['2027-01-01','2027-02-10','2027-03-10','2027-04-10'][i],currency:'AUD',budget:100,source:'manual',days:[{id:'day',day:1,items:[]}]}));
  localStorage.setItem(key,JSON.stringify(rows));
  localStorage.setItem('wander.trip.lifecycle.v1.'+past,JSON.stringify({stage:'planning',notes:[{date:'2027-01-01',text:'Keep this history'}]}));
 },{key,past});
 const raw=()=>page.evaluate(key=>localStorage.getItem(key),key);
 await page.goto(base.origin+'/trip');
 const history=page.getByRole('region',{name:'Archived itineraries'});
 const openPast=async()=>{
  await page.getByRole('button',{name:'View history',exact:true}).click();
  const card=history.getByRole('article').filter({hasText:past});
  await card.getByText('History options',{exact:true}).click();
  await card.getByRole('link',{name:'Restore or delete plan'}).click();
  await page.getByLabel('Start date',{exact:true}).waitFor();
 };
 const before=await raw();
 await openPast();
 await page.getByLabel('Start date',{exact:true}).fill('2027-05-10');
 await page.getByText(/You can keep up to 3 active trips/).waitFor();
 assert.equal(await raw(),before);
 let asked=false;page.once('dialog',async dialog=>{asked=/Permanently delete/.test(dialog.message());await dialog.dismiss();});
 await page.getByRole('button',{name:'Delete plan',exact:true}).click();
 assert.equal(asked,true);assert.equal(await raw(),before);
 await page.getByRole('link',{name:'All trips'}).click();
 const saved=page.getByRole('region',{name:'Saved itineraries'});
 await saved.getByRole('link',{name:/active-b$/}).click();
 await page.getByRole('link',{name:'Overview',exact:true}).click();
 await page.getByRole('button',{name:'Archive trip',exact:true}).click();
 await page.getByRole('button',{name:'Confirm archive',exact:true}).click();
 await page.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'My Memories',exact:true}).click();
 await page.getByRole('region',{name:'Trip summary'}).waitFor();
 await page.getByRole('link',{name:'All trips'}).click();
 await openPast();
 await page.getByLabel('Start date',{exact:true}).fill('2027-05-10');
 await page.waitForFunction(({key,past})=>JSON.parse(localStorage.getItem(key)).find(p=>p.id===past)?.startDate==='2027-05-10',{key,past});
 assert.equal(await page.evaluate(past=>JSON.parse(localStorage.getItem('wander.trip.lifecycle.v1.'+past)).notes[0].text,past),'Keep this history');
 await page.getByRole('link',{name:'All trips'}).click();
 await saved.getByRole('link',{name:/past-restore$/}).waitFor();
 assert.equal(await saved.getByRole('article').count(),3);
 assert.equal(JSON.parse(await raw()).length,4);
});
