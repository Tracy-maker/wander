const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw new Error('Local test server required');
for(const width of [390,1280])test('area search is in the map toolbar and runs only on click at '+width,async()=>{
 const b=await chromium.launch();
 try{
  const p=await b.newPage({viewport:{width,height:900}});
  const calls=[];
  await p.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:(_,fail)=>fail({code:1})}}));
  await p.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.pathname==='/api/discover'){
    const [lat,lng]=['lat','lng'].map(k=>Number(u.searchParams.get(k)));
    calls.push({lat,lng});
    return r.fulfill({json:{places:[{id:'garden',name:'Test garden',latitude:lat,longitude:lng,kind:'park'}]}});
   }
   return u.origin===new URL(base).origin?r.continue():r.abort();
  });
  await p.goto(base+'/attractions');
  await p.getByLabel('City or coordinates').fill('-37.81,144.96');
  await p.getByRole('button',{name:'Search',exact:true}).click();
  const area=p.getByRole('button',{name:'Search this area',exact:true});
  await p.getByRole('heading',{name:'Test garden',exact:true}).waitFor();
  assert.equal(await area.count(),0);
  const initial=calls.length;
  await p.getByRole('button',{name:'Move map',exact:true}).click();
  const canvas=p.locator('.leaflet-container');
  await canvas.scrollIntoViewIfNeeded();
  const box=await canvas.boundingBox();
  await p.mouse.move(box.x+box.width*.70,box.y+box.height*.36);
  await p.mouse.down();
  await p.mouse.move(box.x+box.width*.29,box.y+box.height*.36,{steps:9});
  await p.mouse.up();
  await area.waitFor();
  assert.equal(calls.length,initial);
  assert.equal(await p.locator('.ww-map-controls').getByRole('button',{name:'Search this area',exact:true}).count(),1);
  const toggle=p.getByRole('button',{name:'Done exploring',exact:true});
  await toggle.hover();
  await toggle.focus();
  const colors=await toggle.evaluate(el=>{const s=getComputedStyle(el);return [s.color,s.backgroundColor];});
  assert.deepEqual(colors,['rgb(22, 71, 66)','rgb(220, 238, 228)']);
  assert.equal(await p.getByText(/Looking somewhere new/).count(),0);
  const bounds=await area.boundingBox();
  assert.ok(bounds && bounds.x>=0 && bounds.x+bounds.width<=width && bounds.height>=43);
  await area.click();
  await p.waitForFunction(()=>!document.querySelector('.ww-map-search-area'));
  await p.getByRole('heading',{name:'Test garden',exact:true}).waitFor();
  assert.equal(calls.length,initial+1);
  assert.notDeepEqual(calls[0],calls.at(-1));
 }finally{await b.close();}
});

for(const width of [390,1280])test('a distant map search cannot save a place under the previously selected city at '+width,async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
  page.setDefaultTimeout(8000);
  const calls=[];
  await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:(_,fail)=>fail({code:1})}}));
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!==new URL(base).origin)return route.abort();
   if(url.pathname!=='/api/discover')return route.continue();
   const [latitude,longitude]=['lat','lng'].map(k=>Number(url.searchParams.get(k)));
   calls.push({latitude,longitude,city:url.searchParams.get('city')});
   return route.fulfill({json:{places:[{id:'garden-'+calls.length,name:calls.length===1?'City garden fixture':'Map garden fixture',latitude,longitude,kind:'park'}]}});
  });
  await page.goto(base+'/attractions');
  await page.getByLabel('City or coordinates').fill('Melbourne');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await page.getByRole('heading',{name:'City garden fixture',exact:true}).waitFor();
  assert.equal(calls[0].city,'Melbourne');
  await page.getByRole('button',{name:'Save City garden fixture',exact:true}).click();

  await page.getByRole('button',{name:'Move map',exact:true}).click();
  const canvas=page.locator('.leaflet-container');
  await canvas.scrollIntoViewIfNeeded();
  for(let i=0;i<6;i++){
   await page.locator('.leaflet-control-zoom-out').click();
   await page.waitForTimeout(300);
  }
  // Zoom controls can scroll the map against the fixed mobile header. Recenter
  // after zoom, then let Playwright verify the drag start actually hits the map.
  await page.locator('.leaflet-zoom-anim').waitFor({state:'detached'});
  await canvas.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
  const initialBox=await canvas.boundingBox();
  assert.ok(initialBox,'the map must have a visible drag surface');
  const position={x:Math.floor(initialBox.width*.70),y:Math.floor(initialBox.height*.55)};
  await canvas.hover({position});
  const box=await canvas.boundingBox();
  assert.ok(box,'the map must remain visible while starting a drag');
  await page.mouse.down();
  await page.mouse.move(box.x+Math.floor(box.width*.29),box.y+position.y,{steps:12});
  await page.mouse.up();
  await page.getByRole('button',{name:'Search this area',exact:true}).click();
  await page.getByRole('heading',{name:'Map garden fixture',exact:true}).waitFor();

  assert.ok(Math.abs(calls[1].longitude-calls[0].longitude)>.5);
  assert.equal(calls[1].city,null);
  assert.match(await page.locator('.ww-discovery-area-name').textContent(),/Selected map area/);
  assert.doesNotMatch(await page.locator('.ww-discovery-area-name').textContent(),/Melbourne/);
  await page.getByRole('button',{name:'Explore Map garden fixture',exact:true}).click();
  const details=page.getByRole('dialog',{name:'Map garden fixture'});
  await details.getByRole('button',{name:'Save Map garden fixture',exact:true}).click();
  await details.getByRole('button',{name:'Add Map garden fixture to a trip',exact:true}).click();
  const add=page.getByRole('dialog',{name:'Add to a trip'});
  await add.getByText(/Search for a named city in Explore first/).waitFor();
  assert.equal(await add.getByRole('link',{name:/Create a trip/}).count(),0);
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')).saved);
  assert.equal(saved.find(place=>place.name==='City garden fixture').city.name,'Melbourne');
  assert.equal(saved.find(place=>place.name==='Map garden fixture').city,undefined);
 }finally{await browser.close();}
});
