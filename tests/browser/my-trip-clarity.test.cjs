const {installArtworkFixture}=require('./fixtures/artwork-fixture.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Use a local server.');
const key='wander.pip.itineraries.v1';
const tile=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+AULsAAAAASUVORK5CYII=','base64');
const day1='Federation Square with a longer place name';
for(const width of [320,390,1280]){
 test('My Trip makes the selected stops reachable at '+width,async t=>{
  const browser=await chromium.launch({headless:true,...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width,height:width<700?780:900}});
  await page.route('**/v1/forecast*',r=>r.abort());
  await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:tile}));
  await installArtworkFixture(page);
  await page.addInitScript(({key,day1})=>{
   if(localStorage.getItem(key))return;
   const saved=(id,title,latitude,longitude)=>({id,title,time:'Morning',category:'Sightseeing',estimate:null,place:{id,name:title,latitude,longitude}});
   localStorage.setItem(key,JSON.stringify([
    {id:'simple-trip',name:'Our family trip',destination:'Melbourne, Australia',currency:'AUD',budget:80,startDate:'2027-04-15',days:[
     {id:'day-a',items:[saved('a',day1,-37.8179,144.9691),saved('b','Town Hall',-37.8151,144.9661)]},
     {id:'day-b',items:[saved('c','State Library',-37.8100,144.9652),saved('d','Queen Victoria Market',-37.8071,144.9568)]},
    ]},
   ]));
  },{key,day1});
  await page.goto(base+'/trip');
  await page.getByRole('navigation',{name:'My Trip sections'}).waitFor();
  assert.deepEqual(await page.getByRole('navigation',{name:'My Trip sections'}).locator('strong').allTextContents(),['My Journeys','My Favorites','Daily Spending','My Account / Sync']);
  const tripCard=page.getByRole('link',{name:/Our family trip/});
  const artwork=page.locator('[data-featured=true]');
  await artwork.waitFor();
  const photo=artwork.locator('[data-artwork-path="/guide/my-trip-companions.webp"]');
  await photo.waitFor();
  assert.equal(await page.locator('[data-artwork-path="/guide/my-trip-companions.webp"]').count(),1,'the same beloved photo is used once at the top, not duplicated beneath history');
  assert.equal(await page.locator('[data-artwork-path="/guide/home-photo/plan.webp"]').count(),0,'old featured background is replaced');
  assert.equal(await page.getByText('Different journeys. One little travel companion.',{exact:true}).count(),1);
  const before=await page.evaluate(key=>localStorage.getItem(key),key);
  await artwork.scrollIntoViewIfNeeded();
  assert.deepEqual(await photo.evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight];}),[1600,600]);
  const [photoRect,pipRect,tripRect]=await Promise.all([photo.boundingBox(),artwork.getByRole('button',{name:'Meet Pip, your travel companion'}).boundingBox(),tripCard.boundingBox()]);
  assert.ok(photoRect&&pipRect&&tripRect&&pipRect.height>=44,'original companion remains an accessible action on the top journey banner');
  if(width<700){assert.ok(Math.abs(photoRect.width/photoRect.height-1600/600)<.03,'preserves both worlds without mobile cropping');assert.ok(photoRect.y+photoRect.height<=tripRect.y+1);}
  else assert.ok(photoRect.y<=tripRect.y&&photoRect.y+photoRect.height>=tripRect.y+tripRect.height);
  assert.ok((await artwork.boundingBox()).y<(await page.locator('.ww-trip-history-insights').boundingBox()).y,'the photo is now above trip history');
  let modelRequests=0;page.on('request',request=>{if(request.url().includes('/api/travel-agent'))modelRequests++});
  const companion=artwork.getByRole('button',{name:'Meet Pip, your travel companion'});
  await companion.focus();await page.keyboard.press('Enter');
  const assistant=page.getByRole('complementary',{name:'Pip travel assistant'});
  await assistant.getByRole('textbox',{name:'Ask Pip',exact:true}).waitFor();
  await assistant.getByRole('button',{name:'Minimise Pip'}).click();
  await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Meet Pip, your travel companion');
  assert.equal(modelRequests,0);assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),before);
  await page.evaluate(()=>scrollTo(0,0));
  await tripCard.click();
  const details=page.getByRole('region',{name:'Itinerary',exact:true});
  await page.getByRole('heading',{name:'Our family trip',exact:true}).waitFor();
  await page.getByRole('heading',{name:'Day 1 · 2027-04-15',exact:true}).waitFor();
  const add=details.getByRole('button',{name:'Add stop',exact:true});
  const first=page.getByRole('list',{name:'Stops for this day'}).getByRole('heading',{name:day1,exact:true});
  assert.ok((await add.boundingBox()).height>=43.9,'primary action must be easy to tap');
  const stop=first.locator('xpath=ancestor::li[1]');
  const mapAction=stop.getByRole('button',{name:'Show on map: '+day1,exact:true});
  const swap=stop.getByRole('button',{name:'Change place for '+day1,exact:true});
  const headingSize=await first.evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
  for(const control of [mapAction,swap]){
   const style=await control.evaluate(el=>({size:parseFloat(getComputedStyle(el).fontSize),weight:Number(getComputedStyle(el).fontWeight)}));
   assert.ok(style.size<headingSize&&style.weight<=550,'secondary controls do not compete with the place name');
  }
  const firstOptions=stop.getByLabel('Options for '+day1,{exact:true});
  const menuRect=await firstOptions.boundingBox();assert.ok(menuRect.width>=44&&menuRect.height>=44);
  assert.equal((await firstOptions.innerText()).trim(),'');
  const firstY=(await first.boundingBox()).y;
  if(width<700){const jump=page.getByRole('button',{name:'Day itinerary',exact:true});assert.ok((await jump.boundingBox()).y<780,'schedule shortcut reachable on the initial screen');await jump.click();await first.waitFor();await page.waitForFunction(title=>{const row=[...document.querySelectorAll('.ww-itinerary-stops h3')].find(el=>el.textContent===title);if(!row)return false;const r=row.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;},day1,{timeout:5000});assert.ok((await first.boundingBox()).y<780,'schedule shortcut brings the first stop into view');}else assert.ok(firstY>=0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  if(width<700){
   const menu=page.locator('summary[aria-label="Options for Town Hall"]');
   const pip=page.getByRole('button',{name:'Ask Pip',exact:true});
   const y=(await pip.boundingBox()).y;
   await menu.evaluate((el,desired)=>window.scrollBy({top:el.getBoundingClientRect().top-desired,behavior:'instant'}),y);
   const m=await menu.boundingBox(),p=await pip.boundingBox();
   assert.ok(m&&p&&m.x+m.width<=p.x,'the stop action must stay to the left of the default Pip dock');
   await menu.click();
   await page.getByRole('button',{name:'Edit stop',exact:true}).waitFor();
   await page.getByRole('button',{name:'Edit stop',exact:true}).focus();
   await page.keyboard.press('Escape');
   assert.equal(await menu.evaluate(el=>el===document.activeElement),true);
   assert.equal(await page.getByRole('button',{name:'Edit stop',exact:true}).isVisible(),false);
   await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  }
  const calendar=page.getByRole('region',{name:'Trip calendar'});
  assert.equal(await calendar.isVisible(),false);
  await details.getByText('Choose from calendar',{exact:true}).click();
  await calendar.getByRole('button',{name:/16.*Day 2/}).click();
  await page.getByRole('heading',{name:'Day 2 · 2027-04-16',exact:true}).waitFor();
  assert.equal(await calendar.isVisible(),false,'choosing a day must not require View Day');
  await page.getByRole('heading',{name:'State Library',exact:true}).waitFor();
  if(width<700){
   await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
   await page.getByRole('button',{name:'Show route',exact:true}).waitFor();
   assert.equal(await page.getByText('Choose from calendar',{exact:true}).count(),0);
   assert.equal(await calendar.count(),0);
   await page.getByRole('button',{name:'Previous day',exact:true}).click();
   await page.getByRole('heading',{name:'Day 1 · 2027-04-15',exact:true}).waitFor();
   await page.getByRole('button',{name:'Next day',exact:true}).click();
   await page.getByRole('heading',{name:'Day 2 · 2027-04-16',exact:true}).waitFor();
   await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Day',exact:true}).click();
  }
  await add.click();
  assert.equal(await page.getByLabel('Time (optional)',{exact:true}).isVisible(),false);
  await page.getByText('Add time or details (optional)',{exact:true}).click();
  assert.equal(await page.getByLabel('Time (optional)',{exact:true}).isVisible(),true);
  await page.getByLabel('Stop name',{exact:true}).fill('Temporary place');
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  assert.equal(await page.getByRole('heading',{name:'Temporary place',exact:true}).count(),0);
  await page.getByRole('button',{name:'Reorder stops',exact:true}).click();
  await page.getByRole('button',{name:'Move Queen Victoria Market up'}).click();
  const titles=await page.getByRole('list',{name:'Stops for this day'}).getByRole('heading').allTextContents();
  assert.deepEqual(titles,['Queen Victoria Market','State Library']);
  await page.reload();await page.getByRole('heading',{name:'Day 2 · 2027-04-16',exact:true}).waitFor();
  assert.deepEqual(await page.getByRole('list',{name:'Stops for this day'}).getByRole('heading').allTextContents(),titles);
 });
}
