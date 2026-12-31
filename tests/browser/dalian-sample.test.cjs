const {openPlanPage}=require('./my-plan-navigation.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('This test requires a local application.');
for(const [width,height] of [[390,844],[768,1024],[1280,900]])test('Melbourne sample walkthrough stays usable without storing a trip at '+width,async t=>{
 const browser=await chromium.launch();
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height},isMobile:width===390,hasTouch:width===390,reducedMotion:'reduce'});
 page.setDefaultTimeout(8500);
 const proof=async section=>{if(process.env.SAMPLE_SCREENSHOTS)await page.screenshot({path:require('node:path').join(process.env.SAMPLE_SCREENSHOTS,width+'-'+section+'.png'),fullPage:true});};
 const api=[]; let inside=false;
 await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===new URL(base).origin&&u.pathname.startsWith('/api/')&&inside){api.push(u.pathname);return route.abort();}if(u.origin!==new URL(base).origin){if(inside&&['xhr','fetch'].includes(route.request().resourceType()))api.push(u.hostname);return route.abort();}return route.continue();});
 const saved=()=>page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1'));
 await page.goto(base);
 await page.getByText('Plan a Melbourne trip',{exact:true}).waitFor();
 inside=true;
 await page.getByRole('link',{name:'See the sample plan',exact:true}).click();
 await page.getByRole('heading',{name:'Melbourne, Australia',level:1,exact:true}).waitFor();
 await page.getByText(/Sample data only. Edits are not saved/).waitFor();
 assert.equal(await page.getByText(/hometown/i).count(),0);
 const sampleTitle=page.getByRole('heading',{name:'Melbourne, Australia',level:1,exact:true});
 const font=()=>sampleTitle.evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
 const normal=await font();
 assert.ok(normal>=26&&normal<=28,'sample uses the same title scale as a working trip');
 await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
 assert.ok(await font()>=normal*1.85,'sample title follows text zoom');
 await page.evaluate(()=>{document.documentElement.style.removeProperty('font-size');});
 assert.equal(await saved(),null);
 await page.getByRole('heading',{name:'Federation Square',exact:true}).waitFor();
 await page.getByRole('heading',{name:'National Gallery of Victoria',exact:true}).waitFor();
 await page.getByRole("heading",{name:"Lunch in central Melbourne",exact:true}).waitFor();
 assert.equal(await page.getByRole('list',{name:'Stops for this day'}).locator(':scope > li').count(),9);
 assert.equal(await page.locator('.ww-stop-options:visible').count(),9);
 await page.getByRole('button',{name:'Edit itinerary'}).click();
 assert.equal(await page.locator('.ww-stop-options:visible').count(),9);
 await page.getByRole('button',{name:'Done editing'}).click();
 assert.equal(await page.locator('.ww-stop-options:visible').count(),9);
 await proof('itinerary');
 await openPlanPage(page,'Map');
 const showStops=async()=>{const show=page.getByRole('button',{name:/Show stops/});if(await show.isVisible())await show.click();};
 await showStops();
 for(const name of ['Federation Square','National Gallery of Victoria'])await page.getByRole('button',{name:new RegExp('^Stop [12]: '+name+'$')}).waitFor();
 const next=page.getByRole('button',{name:'Next day',exact:true});
 await next.click();
 await page.getByRole('heading',{name:/^Day 2 ·/}).waitFor();await showStops();

 for(const name of ['Royal Botanic Gardens Melbourne','St Kilda Pier'])await page.getByRole('button',{name:new RegExp('^Stop [12]: '+name+'$')}).waitFor();
 await next.click();
 await page.getByRole('heading',{name:/^Day 3 ·/}).waitFor();await showStops();

 await page.getByRole('button',{name:'Stop 1: Melbourne Museum',exact:true}).waitFor();
 await page.getByRole('button',{name:'Stop 2: Melbourne Zoo',exact:true}).waitFor();
 assert.equal(await saved(),null);
 await page.getByRole('button',{name:'Previous day',exact:true}).click();
 await page.getByRole('button',{name:'Previous day',exact:true}).click();
 await page.getByRole('button',{name:'Drive',exact:true}).click();await showStops();
 await page.getByText(/Drive: this example shows the planned order/).waitFor();
 await proof('routes');
 const nav=page.getByRole('navigation',{name:'Trip workspace'});
 await nav.getByRole('link',{name:'What If',exact:true}).click();
 for(const name of ['Bad weather','Sleep more','Spend less','Less time']){
  await page.getByRole('button',{name,exact:true}).click();
  assert.equal(await page.getByRole('region',{name:'Choose a sample scenario'}).count(),0,'sample selection focuses one scenario');
  if(name==='Sleep more'){
   await page.getByRole('button',{name:'1 hour',exact:true}).click();
   assert.equal(await page.getByRole('button',{name:'1 hour',exact:true}).getAttribute('aria-pressed'),'true');
   await page.getByLabel('When should the day end?').selectOption('original');
  }
  if(name==='Spend less')await page.getByLabel('Savings goal (AUD)').fill('20');
  if(name==='Less time')await page.getByLabel('Finish by (local time)').fill('15:30');
  await page.getByRole('button',{name:'Compare sample day'}).click();
  const comparison=page.getByRole('region',{name:'Sample comparison'});
  await comparison.getByText(/Example recommendation/).waitFor();
  const metrics=comparison.getByRole('table',{name:'Sample plan comparison'});
  await metrics.waitFor();
  assert.equal(await metrics.getByRole('row',{name:'Stops'}).locator('td').first().innerText(),'9');
  const times=await metrics.getByRole('row',{name:name==='Less time'?'Finish':'Start'}).locator('td').allTextContents();
  if(name==='Sleep more'){assert.equal(times[0],'09:30');assert.ok(times[1]>='10:30');}
  if(name==='Less time')assert.ok(times[1]<='15:30');
  if(name==='Spend less'){
   const amounts=await metrics.getByRole('row',{name:'Example optional cost'}).locator('td').allTextContents();
   assert.deepEqual(amounts.map(x=>x.replace(/\s+/g,' ')),['AUD 30.00','AUD 0.00']);
  }
  assert.equal(await comparison.getByText('Compare schedules and details',{exact:true}).evaluate(el=>el.parentElement.open),false);
  if(name==='Sleep more'){
   await comparison.getByRole('button',{name:'Apply to sample'}).click();
   await page.getByText('Sample plan changed in this page only.').waitFor();
   await page.getByRole('button',{name:'Undo sample change'}).click();
   await page.getByText('Original sample restored.').waitFor();
  }else await comparison.getByRole('button',{name:'Keep original'}).click();
  await page.getByRole('region',{name:'Choose a sample scenario'}).waitFor();
 }
 await page.getByRole('button',{name:'Walk less',exact:true}).click();
 await page.getByRole('button',{name:'Compare sample day'}).click();
 await page.getByText(/real walking comparison needs verified walking routes/).waitFor();
 assert.equal(await page.getByRole('button',{name:'Apply to sample'}).count(),0);
 await page.getByRole('button',{name:'Back to scenarios'}).click();

 await page.getByRole('button',{name:'Skip a stop',exact:true}).click();
 await page.getByLabel('Choose a stop').selectOption('sample-visit-fed');
 await page.getByRole('button',{name:'Compare sample day'}).click();
 await page.getByText(/Example recommendation/).waitFor();
 await proof('what-if');
 await page.getByRole('button',{name:'Apply to sample'}).click();
 await page.getByText('Sample plan changed in this page only.').waitFor();
 await page.getByRole('button',{name:'Undo sample change'}).click();
 await page.getByText('Original sample restored.').waitFor();
 await nav.getByRole('link',{name:'My Spending',exact:true}).click();
 await page.getByText('Example payments',{exact:true}).waitFor();
 await page.getByText(/Fictional payments/).waitFor();
 await proof('spending');
 assert.equal(await page.getByRole('button',{name:'Add a payment'}).count(),0);
 await nav.getByRole('link',{name:'My Memories',exact:true}).click();
 await page.getByText(/Example journal/).waitFor();
 await proof('memories');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert.deepEqual(api,[],'sample never calls provider APIs');
 assert.equal(await saved(),null);
 inside=false;
 await page.goto(base+'/help');
 const guide=page.getByRole('region',{name:'How it works'});
 await guide.getByRole('link',{name:'Open the Melbourne example',exact:true}).click();
 await page.getByRole('heading',{name:'Melbourne, Australia',level:1,exact:true}).waitFor();
 await page.getByRole('heading',{name:/^Day 1 ·/}).waitFor();
 assert.equal(await saved(),null);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});
