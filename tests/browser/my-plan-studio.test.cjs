const {chromium}=require('playwright');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
assert.ok(['127.0.0.1','localhost'].includes(new URL(base).hostname));
for(const width of [320,390,768,1280,1440])test('My Trip: five modules, itinerary, map and shared date at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:width<500?844:900},deviceScaleFactor:1,isMobile:width<500,hasTouch:width<960});
 page.setDefaultTimeout(15000);const errors=[];page.on('pageerror',e=>errors.push(e.message));let routeComputations=0;
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return process.env.SPLIT_REAL_TILES==='1'&&u.hostname==='tile.openstreetmap.org'?r.continue():r.abort();if(u.pathname==='/api/route-estimate'){if(r.request().method()==='POST')routeComputations++;return r.fulfill({status:503,json:{}});}if(u.pathname.startsWith('/api/'))return r.fulfill({status:503,json:{}});return r.continue();});
 await page.addInitScript(()=>{if(sessionStorage.getItem('split-test'))return;sessionStorage.setItem('split-test','1');
  const stop=(id,title,time,lat,lng,category)=>({id,title,time,category,place:{id,name:title,latitude:lat,longitude:lng}});
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'split-test',name:'Singapore city break',destination:'Singapore, Singapore',currency:'SGD',budget:400,source:'manual',startDate:'2027-03-24',days:[{id:'d1',day:1,items:[stop('a','National Gallery Singapore','09:00',1.2903,103.8519,'Sightseeing'),stop('b','Maxwell Food Centre','12:30',1.2804,103.8448,'Food'),stop('c','Buddha Tooth Relic Temple','14:00',1.2815,103.8443,'Sightseeing'),stop('d','Gardens by the Bay','16:00',1.2816,103.8636,'Outdoor'),stop('e','Merlion Park','16:45',1.2868,103.8545,'Sightseeing'),stop('f','Esplanade','17:15',1.2897,103.8558,'Culture'),stop('g','Suntec City','17:45',1.2948,103.8575,'Shopping'),stop('h','Bugis Street','18:30',1.3007,103.8558,'Shopping'),stop('i','Kampong Glam','19:30',1.3020,103.8590,'Food')]},{id:'d2',day:2,items:[]}]}]));});
 const nav=page.getByRole('navigation',{name:'Trip workspace'}),schedule=page.getByRole('region',{name:'Schedule',exact:true}),map=page.getByRole('region',{name:"Map of this day's confirmed stops"});
 const itinerary=nav.getByRole('link',{name:'My Itinerary',exact:true}),routes=nav.getByRole('link',{name:'My Routes',exact:true});
 const overflow=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);
 await page.goto(base+'/trip/pip/split-test',{waitUntil:'domcontentloaded',timeout:45000});await schedule.waitFor();
 assert.deepEqual(await nav.locator('[data-workspace-view]').allTextContents(),['My Itinerary','My Routes','What If','My Spending','My Memories']);assert.equal(await itinerary.getAttribute('aria-current'),'page');assert.equal(await map.isVisible(),false);assert.ok(await overflow());assert.equal(await schedule.locator('#ww-trip-stop-list>li').count(),9);
 assert.equal(await page.getByRole('link',{name:/Agenda for this day/}).count(),0);
 const titleButton=schedule.getByRole('button',{name:'Show on map: National Gallery Singapore',exact:true});const style=await titleButton.evaluate(e=>{const s=getComputedStyle(e);return {background:s.backgroundColor,color:s.color}});assert.equal(style.background,'rgba(0, 0, 0, 0)');assert.notEqual(style.color,'rgb(255, 255, 255)');
 if(process.env.SPLIT_SCREENSHOTS)await page.screenshot({path:process.env.SPLIT_SCREENSHOTS+'/itinerary-'+width+'.png'});
 await page.getByRole('button',{name:'Next day'}).click();await schedule.getByText('No stops planned.',{exact:false}).waitFor();
 await page.locator('summary[aria-label="Add stop"]').click();await page.getByRole('button',{name:'Enter a place manually'}).click();
 const dialog=page.getByRole('dialog',{name:'Edit itinerary'});await dialog.waitFor();await dialog.getByRole('textbox',{name:'Stop name'}).fill('Evening walk');await dialog.getByRole('button',{name:'Save stop'}).click();await schedule.getByText('Evening walk',{exact:true}).waitFor();
 await page.getByRole('link',{name:'View day’s route'}).click();await map.waitFor();assert.match(page.url(),/view=routes/);assert.match(page.url(),/date=2027-03-25/);
 if(await page.getByRole('button',{name:/Show stops/}).isVisible())await page.getByRole('button',{name:/Show stops/}).click();await page.locator('#ww-route-stop-list').getByText('Evening walk',{exact:true}).waitFor();
 assert.ok(!await schedule.isVisible());await itinerary.click();await schedule.getByText('Evening walk',{exact:true}).waitFor();
 await page.locator('summary[aria-label="Options for Evening walk"]').click();await page.getByRole('button',{name:'Edit stop'}).click();await dialog.getByRole('textbox',{name:'Stop name'}).fill('Evening stroll');await dialog.getByRole('button',{name:'Save stop'}).click();await schedule.getByText('Evening stroll',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Previous day'}).click();await schedule.getByRole('button',{name:'Show on map: National Gallery Singapore'}).click();await map.waitFor();assert.equal(await routes.getAttribute('aria-current'),'page');
 const modes=map.getByRole('group',{name:'Travel mode'});await modes.waitFor();assert.deepEqual(await modes.getByRole('button').allTextContents(),['Walk','Drive']);
 const surface=map.locator('.ww-myplan-map-surface');await surface.waitFor();await page.evaluate(()=>window.scrollTo(0,0));await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const box=await surface.boundingBox();console.log('map',width,box);if(process.env.SPLIT_SCREENSHOTS)await page.screenshot({path:process.env.SPLIT_SCREENSHOTS+'/map-initial-'+width+'.png'});assert.ok(box.height>=350&&box.y<450);assert.ok(await overflow());assert.equal(routeComputations,0);
 if(width>=960){const list=page.getByRole('complementary',{name:'Map stops'});const l=await list.boundingBox();assert.ok(box.width/(box.width+l.width)>=.74);await page.getByRole('button',{name:/Hide stops/}).click();await page.waitForFunction(()=>{const bar=document.querySelector('.ww-studio-bar').getBoundingClientRect(),button=document.querySelector('.ww-route-toggle-host button')?.getBoundingClientRect(),map=document.querySelector('.ww-itinerary-map-pane').getBoundingClientRect();return button&&button.top>=bar.top-1&&button.bottom<=bar.bottom+1&&map.top-bar.bottom<32;});assert.equal(await list.isVisible(),false);assert.ok((await surface.boundingBox()).width>box.width);await page.getByRole('button',{name:/Show stops/}).click();await list.waitFor();}
 if(await page.getByRole('button',{name:/Show stops/}).isVisible())await page.getByRole('button',{name:/Show stops/}).click();
 const selected=page.locator('#ww-route-stop-a');assert.ok(await selected.evaluate(e=>e.classList.contains('ww-active-itinerary-stop')));
 await page.locator('#ww-route-stop-b button').first().click();assert.ok(await page.locator('#ww-route-stop-b').evaluate(e=>e.classList.contains('ww-active-itinerary-stop')));
 await map.getByRole('button',{name:'All stops'}).click();await map.getByRole('button',{name:'Full screen'}).click();await page.getByRole('dialog',{name:'Full-screen itinerary map'}).waitFor();await page.keyboard.press('Escape');
 if(width<960&&await page.getByRole('button',{name:/Hide stops/}).isVisible())await page.getByRole('button',{name:/Hide stops/}).click();
 if(process.env.SPLIT_SCREENSHOTS)await page.screenshot({path:process.env.SPLIT_SCREENSHOTS+'/routes-'+width+'.png'});
 const headerRect=async()=>{await page.evaluate(()=>window.scrollTo(0,0));return page.evaluate(()=>[...document.querySelectorAll('.ww-trip-introbar,.ww-workspace-nav')].map(e=>{const {x,y,width,height}=e.getBoundingClientRect();return [x,y,width,height]}));};
 const commonHeader=await headerRect();
 for(const [label,view] of [['What If','what-if'],['My Spending','spending'],['My Memories','memories'],['My Itinerary','plan'],['My Routes','routes']]){
  await nav.getByRole('link',{name:label,exact:true}).click();await page.locator(`main[data-fieldnotes="${view}"]`).waitFor();
  const actual=await headerRect();assert.deepEqual(actual,commonHeader,`${view} preserves the shared trip header and navigation geometry`);assert.ok(await overflow());
 }
 assert.equal(await page.locator('.pip-launch').isVisible(),false);assert.ok(await page.getByRole('button',{name:'Ask Pip',exact:true}).isVisible());
 await page.goto(base+'/trip/pip/split-test?view=plan&page=map&date=2027-03-24');await map.waitFor();assert.equal(await routes.getAttribute('aria-current'),'page');
 await page.goto(base+'/trip/pip/split-test?view=plan&page=settings&date=2027-03-24');await page.getByRole('heading',{name:'Plan settings'}).waitFor();
 await page.goto(base+'/trip/pip/split-test?view=plan&date=2027-03-25');await schedule.getByText('Evening stroll',{exact:true}).waitFor();assert.deepEqual(errors,[]);
});
