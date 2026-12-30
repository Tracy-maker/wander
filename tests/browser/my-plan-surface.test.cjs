const {seedRouteLayoutFixture}=require('./seed-route-layout-fixture.cjs');
const {openPlanPage}=require('./my-plan-navigation.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Use a local server.');
for(const width of [320,390,768,1024,1280])test('My Itinerary puts routes beside or above a stable map at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width,height:840},reducedMotion:'reduce'});
 let routeComputations=0;
 await p.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.origin!==new URL(base).origin)return r.abort();
  if(url.pathname==='/api/route-estimate'){
   if(r.request().method()==='POST')routeComputations++;
   return r.fulfill({json:{version:1,regions:[]}});
  }
  return r.continue();
 });
 await seedRouteLayoutFixture(p);await p.goto(base+'/trip/pip/route-layout-fixture');
 const map=p.getByRole('region',{name:"Map of this day's confirmed stops"});
 await openPlanPage(p,'Map');
 await map.waitFor();
 const surface=map.locator('.ww-myplan-map-surface');
 const schedule=p.getByRole('region',{name:'Schedule',exact:true});
 assert.equal(await schedule.isVisible(),false);
 const planner=map.getByRole('region',{name:'Travel estimate'});
 const modes=planner.getByRole('group',{name:'Travel mode'});
 await modes.waitFor();
 // Snapshot after fonts, responsive layout and controls have settled. Both boxes
 // must come from the same rendering frame, not two asynchronous layout reads.
 await p.evaluate(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
 const {initial,pane}=await planner.evaluate(el=>{const a=el.getBoundingClientRect(),b=el.closest('[aria-label="Map of this day\'s confirmed stops"]').querySelector('.ww-myplan-map-surface').getBoundingClientRect();return {pane:{x:a.x,y:a.y,width:a.width,height:a.height},initial:{x:b.x,y:b.y,width:b.width,height:b.height}};});
 assert.ok(initial.height>=(width<960?340:380));
 const desktop=width>=960;
 assert.ok(initial&&pane);
 assert.ok(pane.y+pane.height<=initial.y+2,'route controls stay above the map without covering it');
 const bar=await p.locator('.ww-studio-bar').boundingBox();assert.ok(bar&&pane.x>=bar.x-1&&pane.x+pane.width<=bar.x+bar.width+1,'route controls stay inside the shared date toolbar');
 if(desktop)assert.ok(initial.width>=Math.min(width,1440)*.70,'desktop map retains the majority of the workspace');
 assert.ok(pane.y<840,'route controls are initially in the viewport');
 await modes.getByRole('button',{name:'Walk',exact:true}).click();
 const missing=map.getByText('1 stop needs a confirmed map location',{exact:true});await missing.waitFor();await missing.click();await map.getByRole('button',{name:'Review stops in My Itinerary'}).waitFor();await missing.click();
 assert.equal(routeComputations,0,'opening or changing modes does not calculate a route');
 const after=await surface.boundingBox();
 assert.ok(after.height>=(width<960?340:380)&&Math.abs(after.width-initial.width)<1,'route coverage notices may reflow remaining map height without shrinking it below the usable size');
 const buttons=await modes.getByRole('button').all();
 const bounds=await Promise.all(buttons.map(m=>m.boundingBox()));
 assert.ok(bounds.every(b=>Math.abs(b.width-bounds[0].width)<1&&b.height>=44));
 await map.getByRole('button',{name:'Full screen',exact:true}).click();
 const modal=p.getByRole('dialog',{name:'Full-screen itinerary map'});
 await modal.getByRole('button',{name:'Close full screen'}).waitFor();
 assert.ok(await modal.locator('.leaflet-marker-icon').count()>0);
 await p.keyboard.press('Escape');
 assert.equal(await modal.isVisible(),false);
 await p.waitForFunction(()=>document.activeElement?.textContent?.trim()==='Full screen');
 await p.evaluate(()=>{document.documentElement.style.fontSize='200%';});
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});
