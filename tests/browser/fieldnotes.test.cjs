const {openPlanPage}=require('./my-plan-navigation.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787',origin=new URL(base).origin;
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname));
const photoFixture=path.join(process.cwd(),'.artwork-test-fixtures');
const keys=['wander.pip.itineraries.v1','wanderwhiz.trip.v1','wander.pip.review-draft.v1.fieldnotes-draft'];
const city={name:'Tokyo',country:'JP'};
const places=[{id:'museum',name:'Museum',kind:'attraction',latitude:35.71,longitude:139.77,city},{id:'park',name:'Park',kind:'attraction',latitude:35.72,longitude:139.78,city},{id:'cafe',name:'Cafe',kind:'food',latitude:35.715,longitude:139.765,city},{id:'unknown',name:'Unpinned favorite',kind:'attraction',latitude:null,longitude:null,city}];
const plan={id:'fieldnotes',name:'Tokyo spring getaway',destination:'Tokyo, Japan',departureCity:'Melbourne, Australia',currency:'AUD',budget:2000,source:'manual',startDate:'2031-04-12',days:[{id:'d1',day:1,items:places.slice(0,3).map((place,i)=>({id:'stop-'+i,title:place.name,time:['09:00','12:00','14:00'][i],category:['Sightseeing','Sightseeing','Food'][i],estimate:i===2?null:15,place}))},{id:'d2',items:[]}]};
const stores=[JSON.stringify([plan]),JSON.stringify({currency:'AUD',currencyManual:true,saved:places,expenses:[{id:'pay',name:'Museum admission',day:'2031-04-12',amount:1500,currency:'AUD',category:'Tickets',itineraryId:plan.id},{id:'everyday',name:'Coffee',day:'2031-04-10',amount:500,currency:'AUD',category:'Food'}]}),JSON.stringify({id:'fieldnotes-draft',kind:'chat',updated:Date.now(),plan:{...plan,id:undefined}})];
const detail='/trip/pip/fieldnotes';
const views=[
 ['journeys','/trip','Your trips'],['favorites','/trip#trip-favorites','Places you’ve saved'],
 ['record','/trip#trip-spending','Daily log'],['insights','/trip?spendingView=insights#trip-spending','Spending Breakdown'],
 ['reports','/trip?spendingView=reports#trip-spending','Budget & spending'],['budgets','/trip?spendingView=budgets#trip-spending','Budget & spending'],
 ['account','/trip#trip-sync','My Account / Sync'],['overview',detail+'?view=overview','Overview'],['day',detail+'?view=plan&page=day','Day 1 · 2031-04-12'],
 ['map',detail+'?view=plan&page=map','Day 1 · 2031-04-12'],['places',detail+'?view=plan&page=places','Find places'],['settings',detail+'?view=plan&page=settings','Plan settings'],
 ['whatif',detail+'?view=what-if','What If?'],['myspending',detail+'?view=spending','My Spending'],['memories',detail+'?view=memories','My Memories'],['draft','/trip/draft/fieldnotes-draft','Review your trip']
];
for(const width of [320,390,768,1440])test('Fieldnotes: all sixteen real views, no unexpected mutation or automatic route calls at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});page.setDefaultTimeout(10000);
 await page.clock.setFixedTime(new Date('2031-04-12T08:00:00Z'));
 await page.addInitScript(({keys,stores})=>{if(sessionStorage.getItem('fieldnotes-seed'))return;sessionStorage.setItem('fieldnotes-seed','1');keys.forEach((k,i)=>localStorage.setItem(k,stores[i]))},{keys,stores});
 let modelOrRoutes=0;
 const tile=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+AULsAAAAASUVORK5CYII=','base64');
 await page.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='tile.openstreetmap.org')return r.fulfill({contentType:'image/png',body:tile});
  if(u.origin!==origin)return r.abort();
  if(u.pathname.startsWith('/guide/')){const f=path.join(photoFixture,u.pathname.slice(1));if(fs.existsSync(f))return r.fulfill({path:f,contentType:'image/webp'});}
  if(u.pathname==='/api/route-estimate'&&r.request().method()==='POST'||u.pathname==='/api/travel-agent')modelOrRoutes++;
  return u.pathname.startsWith('/api/')?r.fulfill({status:503,json:{error:'fixture unavailable'}}):r.continue();
 });
 for(const [name,route,heading] of views){
  await page.goto(base+route);
  await page.getByRole('heading',{name:heading,exact:true}).first().waitFor();
  await page.evaluate(()=>document.fonts.ready);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' overflows at '+width);
  if(name==='favorites'){
   await page.getByRole('region',{name:'Saved places map'}).getByText('3 pinned',{exact:true}).waitFor();
   const unpinned=page.getByText('Unpinned favorite',{exact:true});if(!await unpinned.isVisible())await page.getByText(/4 saved places in Tokyo/).click();await unpinned.waitFor();
  }
  if(name==='day'){
   const schedule=page.getByRole('region',{name:'Schedule',exact:true});
   await schedule.waitFor();
   assert.equal(await page.locator('.ww-itinerary-map-pane:visible').count(),0,'My Itinerary is independent at every width');await openPlanPage(page,'Map');assert.equal(await schedule.isVisible(),false);
   const map=page.locator('.ww-itinerary-map-pane:visible .ww-myplan-map-surface');
   await map.waitFor();assert.ok((await map.boundingBox()).height>=350);
   if(width>=960){const [m,l]=await Promise.all([map.boundingBox(),page.getByRole('complementary',{name:'Map stops'}).boundingBox()]);assert.ok(m.width>=l.width*2.5);assert.ok(l.x+l.width<=m.x+1,'compact route stops are left of the map');}
   const expand=page.getByRole('region',{name:"Map of this day's confirmed stops"}).getByRole('button',{name:'Full screen',exact:true});
   await expand.click();await page.getByRole('dialog',{name:'Full-screen itinerary map'}).waitFor();await page.keyboard.press('Escape');
   await openPlanPage(page,'Day');assert.equal(await schedule.isVisible(),true);assert.equal(await map.isVisible(),false);
  }
  if(name==='map'){const map=page.locator('.ww-itinerary-map-pane:visible .ww-myplan-map-surface');await map.waitFor();assert.ok((await map.boundingBox()).width>=width*(width<960?.85:.50));}
  if(name==='whatif'){for(const label of ['Bad weather','Sleep more','Walk less','Spend less','Less time','Skip a stop'])await page.getByRole('button',{name:label,exact:true}).waitFor();}
  if(process.env.FIELDNOTES_SCREENSHOTS&&[390,768,1440].includes(width)){fs.mkdirSync(process.env.FIELDNOTES_SCREENSHOTS,{recursive:true});await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo({top:0,behavior:'instant'})});await page.waitForTimeout(180);await page.screenshot({path:path.join(process.env.FIELDNOTES_SCREENSHOTS,name+'-'+width+'.png'),fullPage:true});}
 }
 assert.equal(modelOrRoutes,0,'navigating and rendering these views does not request paid routing or model calls');
 const actual=await page.evaluate(ks=>ks.map(k=>JSON.parse(localStorage.getItem(k))),keys);
 // Client-side normalization is allowed; user data is not altered by viewing.
 assert.equal(actual[0][0].id,plan.id);assert.equal(actual[0][0].budget,2000);assert.deepEqual(actual[0][0].days.map(d=>d.items.map(i=>i.id)),plan.days.map(d=>d.items.map(i=>i.id)));
 assert.deepEqual(actual[1].expenses.map(x=>[x.id,x.amount,x.currency]),[['pay',1500,'AUD'],['everyday',500,'AUD']]);assert.equal(actual[2].id,'fieldnotes-draft');
});
