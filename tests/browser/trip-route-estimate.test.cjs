const {enterEditMode:enterTripEdit}=require('./my-plan-navigation.cjs');
const {openRouteDetails}=require('./route-results-ui.cjs');
const {openPlanPage}=require('./my-plan-navigation.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');
// Isolate routing tests from current forecasts; weather alerts have independent browser tests.
const isolateForecast=page=>page.route('**/v1/forecast*',r=>r.fulfill({status:503,json:{error:'Unneeded live forecast in route fixture'}}));
const tile=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+AULsAAAAASUVORK5CYII=','base64');

const pilotManifest={version:1,regions:[
 {id:'test-tokyo',bounds:[35.55,35.79,139.57,139.85],modes:['walk','car','transit'],officialUrl:'https://developers.example.test/gtfs'},
 {id:'test-mel',bounds:[-38,-37.72,144.82,145.11],modes:['walk','car','transit']}
]};

test('two aligned road route buttons, no public transport, and no itinerary changes on desktop and phone',async t=>{
 const browser=await chromium.launch({headless:true,...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}});
 t.after(()=>browser.close());
 for(const viewport of [{width:1260,height:900},{width:390,height:844},{width:320,height:650}]){
  const page=await browser.newPage({viewport});t.after(()=>page.close());
  await isolateForecast(page);
  const seen=[];
  let verifiedTransit=false,coverageHits=0;
  await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:tile}));
  await page.route('**/api/route-estimate',r=>{
  if(r.request().method()==='GET'){coverageHits++;return r.fulfill({json:pilotManifest});}
   const sent=r.request().postDataJSON();seen.push(sent.mode);
   if(sent.mode==='transit'&&verifiedTransit)return r.fulfill({json:{status:'ok',coverage:'partial',routes:[{
    totalSeconds:2280,arriveAt:'2026-12-16T09:38:00+09:00',legs:[{mode:'RAIL',from:{name:'Start platform'},to:{name:'End platform'},route:{shortName:'Example Line'},geometrySource:'stop_sequence_only'}]
   }]}});
   return r.fulfill({json:sent.mode==='transit'?{status:'no_verified_route',routes:[]}:{status:'ok',routes:[{totalSeconds:900,arriveAt:'2026-12-16T09:15:00+09:00',
    legs:[{mode:'WALK',distance:350,from:{name:'Start'},to:{name:'End'},route:null,geometrySource:'street_network',legGeometry:{points:'gdtxEwtmsYnaAgFnk@yN'},start:{scheduledTime:'2026-12-16T09:00:00+09:00'},end:{scheduledTime:'2026-12-16T09:15:00+09:00'}}]}]}});
  });
  // New context; use known pins near the reported west Tokyo corridor, not user data.
  await page.addInitScript(()=>{
   if(localStorage.getItem('route-fixture'))return;
   localStorage.setItem('route-fixture','yes');
   const items=[['Shimokitazawa',35.66164,139.66684],['Sangenjaya',35.64388,139.67053]].map(([name,latitude,longitude],i)=>({id:'r'+i,title:name,time:i?'09:10':'09:00',estimate:null,place:{id:'r'+i,name,latitude,longitude}}));
   localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'route-check',destination:'Tokyo',currency:'JPY',budget:5000,startDate:'2026-12-16',days:[{items}]}]));
  });
  await page.goto(base+'/trip/pip/route-check');
  await openPlanPage(page,'Map');
  await page.evaluate(()=>{
   const aside=document.createElement('aside');aside.className='pip-greeting';aside.id='synthetic-route-greeting';aside.textContent='A greeting that should not cover route controls';document.body.append(aside);
  });
  const greeting=page.locator('#synthetic-route-greeting');
  assert.equal(await greeting.isVisible(),false,'the My Itinerary workspace hides the decorative greeting so it cannot obstruct core controls');
  await page.getByText('Numbered pins show your stop order.',{exact:false}).waitFor();
  assert.equal(await page.locator('.leaflet-overlay-pane path').count(),0,'default map must not draw straight stop connectors');

  const group=page.getByRole('group',{name:'Travel mode',exact:true});
  assert.deepEqual(await group.getByRole('button').allTextContents(),['Walk','Drive']);
  assert.equal(await group.getByRole('button',{name:'Walk'}).getAttribute('aria-pressed'),'true');
  assert.equal(coverageHits,0);assert.equal(seen.length,0);
  assert.equal(await page.getByRole('link',{name:'Official transport information'}).count(),0);
  await group.getByRole('button',{name:'Drive',exact:true}).click();
  assert.equal(await group.getByRole('button',{name:'Drive',exact:true}).getAttribute('aria-pressed'),'true');
  await group.getByRole('button',{name:'Walk',exact:true}).click();
  await page.getByRole('button',{name:'Show route',exact:true}).click();await openRouteDetails(page);
  await page.getByText('About 15 min',{exact:true}).waitFor();
  await page.getByText('0.35 km',{exact:true}).waitFor();
  await page.getByText('This estimate arrives after the next planned stop.').waitFor();
  const line=page.locator('path.ww-route-line-walk');
  const outline=page.locator('path.ww-route-line-outline');
  assert.equal(await line.getAttribute('stroke'),'#9a3200');
  assert.equal(await outline.getAttribute('stroke'),'#fff');
  assert.ok(Number(await outline.getAttribute('stroke-width'))>Number(await line.getAttribute('stroke-width')));
  await page.getByRole('group',{name:'Route legend'}).getByText('Walk',{exact:true}).waitFor();
  assert.deepEqual(seen,['walk']);
  assert.equal(coverageHits,1,'only the first explicit Show route needs the coverage manifest');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const times=await page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0].days[0].items.map(s=>s.time));
  assert.deepEqual(times,['09:00','09:10']);
  const canvas=await page.locator('.ww-route-map-canvas').boundingBox();
  const panel=await page.getByRole('region',{name:'Travel estimate',exact:true}).boundingBox();
  assert.ok(canvas&&panel&&canvas.height>=280);
  const bar=await page.locator('.ww-studio-bar').boundingBox();assert.ok(bar&&panel.x>=bar.x-1&&panel.x+panel.width<=bar.x+bar.width+1&&panel.y+panel.height<=canvas.y+2,'route controls share the day toolbar above the uncluttered map at every width');
  const modeBoxes=await Promise.all((await group.getByRole('button').all()).map(button=>button.boundingBox()));
  assert.ok(modeBoxes.every(box=>Math.abs(box.y-modeBoxes[0].y)<=1&&Math.abs(box.width-modeBoxes[0].width)<=1&&box.height>=44&&box.height===modeBoxes[0].height));
  const styles=await group.getByRole('button').evaluateAll(buttons=>buttons.map(button=>{
   const css=getComputedStyle(button);return [css.fontSize,css.fontWeight,css.borderRadius,css.padding];
  }));
  assert.ok(styles.every(style=>JSON.stringify(style)===JSON.stringify(styles[0])));
  if(process.env.ROUTE_UI_EVIDENCE_DIR){
   await page.locator('.ww-route-map-layout').screenshot({path:process.env.ROUTE_UI_EVIDENCE_DIR+'/route-layout-'+viewport.width+'.png'});
  }
  await openPlanPage(page,'Day');
  await page.getByRole('list',{name:'Stops for this day'}).waitFor();
  assert.equal(await line.isVisible(),false,'the independent itinerary never displays the map');
  await openPlanPage(page,'Map');
  await line.waitFor();
  assert.deepEqual(seen,['walk'],'view changes reuse the verified route instead of calling the service again');
  assert.equal(await page.getByRole('button',{name:/Close route planner|Hide details/}).count(),0);
  assert.equal(await page.getByRole('button',{name:'Show route',exact:true}).count(),1);
  await page.close();
 }
});

test('suggest a faster stop order without moving a fixed stop or writing without approval',async t=>{
 const browser=await chromium.launch({headless:true,...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}});t.after(()=>browser.close());
 for(const viewport of [{width:1260,height:900},{width:390,height:844}]){
  const page=await browser.newPage({viewport});t.after(()=>page.close());
  await isolateForecast(page);
  await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:tile}));
  await page.route('**/api/route-estimate',r=>{
  if(r.request().method()==='GET')return r.fulfill({json:pilotManifest});
   const {origin,destination,mode}=r.request().postDataJSON();
   assert.equal(mode,'walk');
   const length=Math.abs(origin[0]-destination[0]);
   return r.fulfill({json:{status:'ok',routes:[{totalSeconds:Math.round(120+length*60000),legs:[{geometrySource:'street_network',legGeometry:{points:'fixture'}}]}]}});
  });
  await page.addInitScript(()=>{
   const key='wander.pip.itineraries.v1';if(localStorage.getItem(key))return;
   const items=[['Start',35.65,'08:45'],['Far',35.69,'Morning'],['Near',35.66,'Morning'],['Fixed time',35.70,'12:00']].map(([name,latitude,time],i)=>({id:'r'+i,title:name,time,estimate:null,place:{id:'r'+i,name,latitude,longitude:139.68}}));
   localStorage.setItem(key,JSON.stringify([{id:'route-order-check',destination:'Tokyo',currency:'JPY',budget:5000,startDate:'2026-12-16',days:[{items}]}]));
  });
  const getOrder=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0].days[0].items.map(x=>[x.id,x.time]));
  await page.goto(base+'/trip/pip/route-order-check');
  await openPlanPage(page,'Map');
  await page.getByRole('button',{name:'Walk',exact:true}).click();
  await page.getByRole('button',{name:'Show route',exact:true}).click();await openRouteDetails(page);
  await page.getByRole('button',{name:'Suggest stop order'}).click();
  await page.getByText(/Suggested order.*min less travel/).waitFor();
  assert.deepEqual(await getOrder(),[['r0','08:45'],['r1','Morning'],['r2','Morning'],['r3','12:00']]);
  await page.getByRole('button',{name:'Apply suggested order'}).click();
  assert.deepEqual(await getOrder(),[['r0','08:45'],['r2','Morning'],['r1','Morning'],['r3','12:00']]);
 }
});

test('seven pinned stops show one whole-day route including the added restroom',async t=>{
 const browser=await chromium.launch({headless:true,...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});
 await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:tile}));
 const requests=[];
 await page.route('**/api/route-estimate',r=>{
  if(r.request().method()==='GET')return r.fulfill({json:pilotManifest});
  requests.push(r.request().postDataJSON());
  return r.fulfill({json:{status:'ok',routes:[{totalSeconds:365,arriveAt:'2026-12-16T09:07:00+09:00',legs:[{mode:'WALK',geometrySource:'street_network',legGeometry:{points:'gdtxEwtmsYnaAgFnk@yN'}}]}]}});
 });
 await page.addInitScript(()=>{
  const items=Array.from({length:7},(_,i)=>{
   const title=i===6?'Public restroom':'Test place '+(i+1),id='r'+i;
   return {id,title,time:'Morning',category:i===6?'Restroom':'Sightseeing',estimate:null,place:{id,name:title,latitude:35.64+i*.002,longitude:139.68+i*.002}};
  });
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'seven-pin-route',destination:'Tokyo',currency:'JPY',budget:5000,startDate:'2026-12-16',days:[{items}]}]));
 });
 await page.goto(base+'/trip/pip/seven-pin-route');
 await openPlanPage(page,'Map');
 assert.equal(await page.getByLabel('Stop order',{exact:true}).count(),0);
 await page.waitForFunction(()=>document.querySelectorAll('.leaflet-marker-pane [role=button]').length===7);
 await page.getByRole('button',{name:'Show route',exact:true}).waitFor();
 assert.equal(await page.getByLabel('Leave at',{exact:true}).isVisible(),false);
 assert.equal(await page.getByRole('combobox',{name:'Route stops'}).count(),0);
 assert.equal(await page.getByRole('button',{name:'Show route',exact:true}).count(),1);
 assert.equal(requests.length,0);
 assert.equal(await page.locator('.leaflet-overlay-pane path').count(),0);
 await page.getByRole('button',{name:'Walk',exact:true}).click();
 await page.getByRole('button',{name:'Show route',exact:true}).click();
 await page.locator('.ww-mobile-route-summary').getByText(/37 min.*travel only/).waitFor();
 assert.equal(await page.locator('.ww-route-results-tray').evaluate(el=>el.open),false,'details stay collapsed until requested');
 await openRouteDetails(page);await page.getByText('Route for all 7 stops',{exact:true}).waitFor();
 assert.equal(requests.length,6,'one whole-day action checks all six sections');
 assert.ok(Math.abs(requests[5].destination[0]-35.652)<.0001);
 assert.equal(await page.locator('path.ww-route-line-walk').count(),6);
 // The mobile result must not cover any portion of the interactive map.
 await page.locator('.ww-mobile-route-summary').getByText(/37 min.*travel only/).waitFor();
 for(const width of [320,390,768]){
  await page.setViewportSize({width,height:844});
  await page.waitForFunction(()=>{const s=document.querySelector('.ww-mobile-route-summary'),m=document.querySelector('.ww-myplan-map-surface'),r=document.querySelector('.ww-route-results-tray'),d=document.querySelector('.ww-routes-stop-drawer');return s?.getBoundingClientRect().bottom<=m?.getBoundingClientRect().top+1&&m?.getBoundingClientRect().bottom<=r?.getBoundingClientRect().top+1&&r?.getBoundingClientRect().bottom<=d?.getBoundingClientRect().top+1;});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }
 await page.setViewportSize({width:390,height:844});
 await page.getByRole('button',{name:'Details ↓',exact:true}).click();
 await page.getByText('Route details',{exact:true}).click();
 await page.getByText('6. Test place 6 → 7. Public restroom',{exact:true}).waitFor();
 assert.equal(requests.length,6,'viewing directions does not request or replace the full route');
 assert.equal(await page.locator('path.ww-route-line-walk').count(),6);
});


test('international stops expose per-mode external directions without inventing route lines or times',async t=>{
 const browser=await chromium.launch({headless:true,...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}});t.after(()=>browser.close());
 for(const [city,lat,lng,official] of [
  ['Helsinki, Finland',60.17,24.94,'www.hel.fi'],
  ['Auckland, New Zealand',-36.85,174.77,'at.govt.nz'],
  ['Singapore',1.29,103.85,'www.lta.gov.sg'],
  ['Buenos Aires, Argentina',-34.60,-58.38,'turismo.buenosaires.gob.ar'],
  ['Cape Town, South Africa',-33.925,18.425,'www.myciti.org.za'],
  ['Toronto, Canada',43.65,-79.38,null],
 ]){
  const page=await browser.newPage({viewport:{width:390,height:844}});t.after(()=>page.close());
  await isolateForecast(page);
  let requests=0;
  await page.route('**/api/route-estimate',r=>{if(r.request().method()==='GET')return r.fulfill({json:{version:1,regions:[]}});requests++;return r.abort();});
  await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:tile}));
  await page.addInitScript(({city,lat,lng})=>{
   const items=[0,1,2,3].map(i=>({id:'p'+i,title:'Test place '+i,time:'Morning',estimate:null,place:{id:'p'+i,name:'Test place '+i,latitude:lat+.002*i,longitude:lng+.002*i}}));
   localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'travel-link',destination:city,currency:'AUD',budget:5000,startDate:'2026-12-16',days:[{items}]}]));
  },{city,lat,lng});
  await page.goto(base+'/trip/pip/travel-link');
  await openPlanPage(page,'Map');
  await page.getByRole('button',{name:'Show route',exact:true}).click();await openRouteDetails(page);
  await page.getByText('Routing coverage unavailable for this day',{exact:true}).waitFor();
  const missing=page.getByRole('list',{name:'Unverified connections'});
  assert.equal(await missing.isVisible(),false,'technical details are not shown by default');
  const info=page.getByRole('link',{name:'Official transport information',exact:true});
  assert.equal(await info.count(),0);
  const google=page.getByRole('listitem').filter({hasText:'2. Test place 1 → 3. Test place 2'}).getByRole('link',{name:'Check in Google Maps',exact:true});
  for(const [label,mode] of [['Walk','walking'],['Drive','driving']]){
    await page.getByRole('button',{name:label,exact:true}).click();
    await page.getByRole('button',{name:'Show route',exact:true}).click();await openRouteDetails(page);
    const routeDetails=page.getByText('Route details',{exact:true});
    if(!await missing.isVisible())await routeDetails.click();
    assert.equal(await info.count(),0,'transit-only fallback must not leak into road modes');
    const whole=new URL(await page.getByRole('link',{name:'Open whole route in Google Maps'}).getAttribute('href'));
    const pins=k=>whole.searchParams.get(k).split('|').map(p=>p.split(',').map(Number));
    const near=(point,i)=>Math.abs(point[0]-(lat+i*.002))<.00001&&Math.abs(point[1]-(lng+i*.002))<.00001;
    assert.equal(whole.searchParams.get('travelmode'),mode);
    assert.ok(near(pins('origin')[0],0)&&near(pins('destination')[0],3));
    assert.ok(pins('waypoints').length===2&&pins('waypoints').every((point,i)=>near(point,i+1)));
    const url=new URL(await google.getAttribute('href'));
    assert.equal(url.searchParams.get('travelmode'),mode);
    assert.ok(Math.abs(Number(url.searchParams.get('origin').split(',')[0])-(lat+.002))<.00001);
  }
  assert.equal(requests,0);
  assert.equal(await page.locator('.leaflet-overlay-pane path').count(),0);
  assert.equal(await page.getByRole('button',{name:'Show route',exact:true}).count(),1);
 }
});

test('stale Australian transit coverage cannot produce transport buttons or provider requests',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 for(const width of [390,768,1280]){
  const page=await browser.newPage({viewport:{width,height:844}});try{
   await isolateForecast(page);let posts=0;
   await page.route('**/api/route-estimate',r=>{if(r.request().method()==='GET')return r.fulfill({json:{version:1,regions:[{id:'old',bounds:null,modes:['transit']}]}});posts++;return r.abort();});
   await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:tile}));
   await page.addInitScript(()=>{const items=[0,1,2].map(i=>({id:'p'+i,title:'Place '+i,time:'10:00',estimate:null,place:{id:'p'+i,name:'Place '+i,latitude:-33.87+.002*i,longitude:151.21+.002*i}}));localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'au-retired',destination:'Sydney, Australia',currency:'AUD',budget:500,startDate:'2027-01-17',transport:'Train booking kept',days:[{items}]}]));});
   await page.goto(base+'/trip/pip/au-retired');await openPlanPage(page,'Map');
   await page.getByRole('button',{name:'Show route',exact:true}).click();await openRouteDetails(page);await page.getByText('Routing coverage unavailable for this day',{exact:true}).waitFor();
   assert.deepEqual(await page.getByRole('group',{name:'Travel mode'}).getByRole('button').allTextContents(),['Walk','Drive']);
   assert.equal(await page.locator('a[href*="travelmode=transit"]').count(),0);assert.equal(posts,0);
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0].transport),'Train booking kept');
  }finally{await page.close();}
 }
});

test('appending and inserting stops recalculates changed connections and reuses unchanged verified legs',async t=>{
 const browser=await chromium.launch({headless:true,...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});
 await isolateForecast(page);
 const calls=[];
 await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:tile}));
 await page.route('**/api/route-estimate',r=>{
  if(r.request().method()==='GET')return r.fulfill({json:pilotManifest});
  calls.push(r.request().postDataJSON());
  return r.fulfill({json:{status:'ok',routes:[{totalSeconds:calls.length===1?600:120,arriveAt:'2026-12-16T10:17:00+09:00',legs:[{mode:'CAR',geometrySource:'street_network',legGeometry:{points:'gdtxEwtmsYnaAgFnk@yN'}}]}]}});
 });
 await page.addInitScript(()=>{
  const key='wander.pip.itineraries.v1';
  const stop=(id,title,latitude)=>({id,title,estimate:null,time:'Morning',place:{id,name:title,latitude,longitude:139.67}});
  const items=[stop('a','First pinned stop',35.66),stop('b','Second pinned stop',35.65)];
  localStorage.setItem(key,JSON.stringify([{id:'refresh-route',destination:'Tokyo',currency:'JPY',budget:5000,startDate:'2026-12-16',days:[{items}]}]));
 });
 const edit=(index,id,latitude)=>page.evaluate(({index,id,latitude})=>{
   const key='wander.pip.itineraries.v1',trips=JSON.parse(localStorage.getItem(key));
   trips[0].days[0].items.splice(index,0,{id,title:'New restroom '+id,estimate:null,time:'Morning',place:{id,name:'New restroom '+id,latitude,longitude:139.67}});
   localStorage.setItem(key,JSON.stringify(trips));
   window.dispatchEvent(new StorageEvent('storage',{key}));
 },{index,id,latitude});
 await page.goto(base+'/trip/pip/refresh-route');
 await openPlanPage(page,'Map');
 await page.getByRole('button',{name:'Drive',exact:true}).click();
 await page.getByText('Route options',{exact:true}).click();
 await page.getByLabel('Leave at').fill('10:15');
 await page.getByRole('button',{name:'Show route',exact:true}).click();await openRouteDetails(page);
 await page.getByText('About 10 min',{exact:true}).waitFor();
 assert.equal(calls.length,1);
 await edit(2,'appended',35.64);
 await page.getByText('Route for all 3 stops',{exact:true}).waitFor();
 await page.getByText('About 12 min total travel, not counting stops.',{exact:true}).waitFor();
 assert.equal(calls.length,2);
 assert.deepEqual(calls.slice(1).map(r=>[r.origin[0],r.destination[0]]).sort(),[[35.65,35.64]]);
 assert.ok(calls.slice(1).every(r=>r.mode==='car'&&r.time==='10:15'));
 assert.equal(await page.locator('path.ww-route-line-drive').count(),2);
 await edit(1,'inserted',35.658);
 await page.getByText('Route for all 4 stops',{exact:true}).waitFor();
 assert.equal(calls.length,4);
 assert.deepEqual(calls.slice(2).map(r=>[r.origin[0],r.destination[0]]).sort(),[[35.658,35.65],[35.66,35.658]]);
 assert.equal(await page.getByRole('button',{name:'Drive',exact:true}).getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('path.ww-route-line-drive').count(),3);
 await page.getByText('Route details',{exact:true}).click();
 await page.getByText('1. First pinned stop → 2. New restroom inserted',{exact:true}).waitFor();
 assert.equal(calls.length,4,'inspecting directions does not re-request the route');
 assert.equal(await page.locator('path.ww-route-line-drive').count(),3,'keep the full route drawn while inspecting directions');
 const ids=await page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0].days[0].items.map(x=>x.id));
 assert.deepEqual(ids,['a','inserted','b','appended']);
});

test('Perth gains whole-day routes and respects the shared road engine’s concurrency limit',async t=>{
 const browser=await chromium.launch({headless:true,...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}});t.after(()=>browser.close());
 for(const [width,variant] of [[390,'global'],[1260,'regional'],[390,'bounded-shared']]){
  const page=await browser.newPage({viewport:{width,height:880}});t.after(()=>page.close());
  await isolateForecast(page);
  await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:tile}));
  const requests=[];
  let active=0,maxActive=0;
  await page.route('**/api/route-estimate',async r=>{
   const areas=[{id:'perth',bounds:[-32.43,-31.60,115.61,116.10],modes:['walk','car','transit']}];
   if(variant==='global')areas.push({id:'global-road',bounds:null,modes:['walk','car']});
   if(variant==='bounded-shared')areas[0]={...areas[0],id:'shared-regression',maxConcurrentLegs:1};
   if(r.request().method()==='GET')return r.fulfill({json:{version:1,regions:areas}});
   const {mode,origin,destination}=r.request().postDataJSON();requests.push({mode,origin,destination});
   maxActive=Math.max(maxActive,++active);
   if(variant!=='regional'&&active>1){active--;return r.fulfill({status:503,json:{status:'unavailable',routes:[]}});}
   await new Promise(resolve=>setTimeout(resolve,100));
   active--;
   return r.fulfill({json:{status:'ok',coverage:'network',routes:[{totalSeconds:300,arriveAt:'2026-12-16T09:05:00+08:00',legs:[{mode:'WALK',distance:350,from:{name:'Start'},to:{name:'End'},route:null,geometrySource:'street_network',legGeometry:{points:'gdtxEwtmsYnaAgFnk@yN'}}]}]}});
  });
  await page.addInitScript(()=>{
   const items=[0,1,2,3,4].map(i=>({id:'p'+i,title:'Perth stop '+(i+1),time:'Morning',place:{id:'p'+i,name:'Perth stop '+(i+1),latitude:-31.95-.001*i,longitude:115.86+.001*i}}));
   localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'perth-coverage',destination:'Perth, Australia',currency:'AUD',budget:500,startDate:'2026-12-16',days:[{items}]}]));
  });
  await page.goto(base+'/trip/pip/perth-coverage');
  await openPlanPage(page,'Map');
  await page.getByRole('button',{name:'Walk',exact:true}).click();
  await page.getByRole('button',{name:'Show route',exact:true}).click();await openRouteDetails(page);
  await page.getByText('Route for all 5 stops',{exact:true}).waitFor();
  await page.getByText('About 20 min total travel, not counting stops · 1.40 km.',{exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelectorAll('path.ww-route-line-walk').length===4);
  assert.equal(requests.length,4);
  assert.equal(maxActive,variant==='regional'?2:1);
  assert.ok(requests.every(x=>x.mode==='walk'));
  assert.equal(await page.getByRole('combobox',{name:'Route stops'}).count(),0);
 }
});

test('an in-flight route cannot finish drawing after its stops leave provider coverage',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 const baseKey='wander.pip.itineraries.v1';
 let release,seen;
 const awaiting=new Promise(resolve=>{seen=resolve;});
 const delayed=new Promise(resolve=>{release=resolve;});
 t.after(()=>release());
 const origin=new URL(base).origin;
 await page.route('**/*',async r=>{
  const request=r.request(),u=new URL(request.url());
  if(u.hostname==='tile.openstreetmap.org')return r.fulfill({status:200,contentType:'image/png',body:tile});
  if(u.origin!==origin)return r.abort();
  if(u.pathname!=='/api/route-estimate')return r.continue();
  if(request.method()==='GET')return r.fulfill({json:{version:1,regions:[{id:'tiny-tokyo',bounds:[35.645,35.665,139.66,139.68],modes:['car']}]}});
  seen(request);await delayed;
  try{return await r.fulfill({json:{status:'ok',coverage:'network',routes:[{totalSeconds:300,arriveAt:'2026-12-16T09:05:00+09:00',legs:[{mode:'CAR',geometrySource:'street_network',legGeometry:{points:'gdtxEwtmsYnaAgFnk@yN'}}]}]}});}catch{/* canceled by the view */}
 });
 await page.addInitScript(key=>{
  if(localStorage.getItem(key))return;
  const s=(id,latitude)=>({id,title:id,time:'Morning',place:{id,name:id,latitude,longitude:139.67}});
  localStorage.setItem(key,JSON.stringify([{id:'stale-route',destination:'Tokyo, Japan',currency:'JPY',budget:0,startDate:'2026-12-16',days:[{items:[s('First stop',35.656),s('Second stop',35.65)]}]}]));
 },baseKey);
 await page.goto(base+'/trip/pip/stale-route');
 await openPlanPage(page,'Map');
 await page.getByRole('button',{name:'Drive',exact:true}).click();
 await page.getByRole('button',{name:'Show route',exact:true}).click();
 const request=await awaiting;
 await page.evaluate(key=>{
  const trips=JSON.parse(localStorage.getItem(key));
  trips[0].days[0].items[1].place.latitude=35.681;
  localStorage.setItem(key,JSON.stringify(trips));
  window.dispatchEvent(new StorageEvent('storage',{key}));
 },baseKey);
 await page.getByText(/Driving isn’t covered/).waitFor();
 const planner=page.getByRole('region',{name:"Map of this day's confirmed stops"});
 assert.equal(await planner.getByText(/Checking route…/).count(),0,'old query must not leave a loading status');
 release();
 await request.response().catch(()=>null);
 assert.equal(await page.locator('path.ww-route-line-drive').count(),0);
 assert.equal(await planner.getByText(/About 5 min/).count(),0);
});

for(const [label,mode,dailyLimit] of [['Walk','walk',false],['Drive','car',false],['Walk','walk',true]]) test(dailyLimit?'Geoapify daily limit keeps the day and shows external directions':'Geoapify '+mode+' verifies one wholly uncovered day through the shared route API',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:840}});
 const calls=[];
 const date='2026-12-17';
 await page.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url());
  assert.notEqual(url.hostname,'api.geoapify.com','browser must not call the provider directly');
  if(url.hostname==='tile.openstreetmap.org')return r.fulfill({status:200,contentType:'image/png',body:tile});
  if(url.origin!==new URL(base).origin)return r.abort();
  if(url.pathname!=='/api/route-estimate')return r.continue();
  if(req.method()==='GET')return r.fulfill({json:{version:1,regions:[],geoapifyFallback:{maxWaypoints:10}}});
  calls.push(req.postDataJSON());
  if(dailyLimit)return r.fulfill({json:{status:'not_covered',routes:[],notice:'geoapify_daily_limit'}});
  return r.fulfill({json:{status:'ok',coverage:'network',region:'geoapify',routes:[{totalSeconds:720,legs:[0,1].map(i=>({
   mode:mode==='walk'?'WALK':'CAR',durationSeconds:360,distance:400,route:null,from:{name:'Start'},to:{name:'End'},
   geometrySource:'street_network',legGeometry:{points:'gdtxEwtmsYnaAgFnk@yN'},end:{scheduledTime:date+'T09:'+String(6*(i+1)).padStart(2,'0')+':00'}
  }))}]}});
 });
 await page.addInitScript(date=>{
  const items=[[-31.95,115.86],[-31.96,115.87],[-31.97,115.88]].map(([latitude,longitude],i)=>({id:'p'+i,title:'Pinned stop '+i,time:'Morning',place:{id:'p'+i,name:'Pinned stop '+i,latitude,longitude}}));
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'geo-day',destination:'Perth, Australia',currency:'AUD',budget:500,startDate:date,days:[{items}]}]));
 },date);
 await page.goto(base+'/trip/pip/geo-day');
 await openPlanPage(page,'Map');
 await page.getByRole('button',{name:label,exact:true}).click();
 await page.getByRole('button',{name:'Show route',exact:true}).click();await openRouteDetails(page);
 if(dailyLimit){
  const planner=page.getByRole('region',{name:"Map of this day's confirmed stops"});
  await planner.getByText(/Today’s free routing allowance has been reached. Please try again tomorrow. You can still explore destinations and view previously saved routes./).waitFor();
  await planner.getByRole('link',{name:'Open whole route in Google Maps',exact:true}).waitFor();
  assert.equal(await planner.getByText(/total travel, not counting stops/).count(),0);
  assert.equal(calls.length,1,'daily-limit result does not trigger a retry or other native legs');
  return;
 }
 await page.getByText('Route for all 3 stops',{exact:true}).waitFor();
 await page.getByText('About 12 min total travel, not counting stops · 0.80 km.',{exact:true}).waitFor();
 const planner=page.getByRole('region',{name:"Map of this day's confirmed stops"});
 assert.equal(await planner.getByRole('link',{name:'Geoapify',exact:true}).getAttribute('href'),'https://www.geoapify.com/');
 assert.equal(await planner.getByRole('link',{name:'OpenStreetMap contributors',exact:true}).getAttribute('href'),'https://www.openstreetmap.org/copyright');
 assert.deepEqual(calls,[{origin:[-31.95,115.86],destination:[-31.97,115.88],waypoints:[[-31.96,115.87]],date,time:'09:00',mode}]);
});

test('over-limit or partly unpinned day retains direct links only for known adjacent pairs',async t=>{
 const browser=await chromium.launch({headless:true,...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}});
 t.after(()=>browser.close());
 for(const missing of [false,true]){
  const page=await browser.newPage({viewport:{width:390,height:844}});t.after(()=>page.close());
  let calls=0;
  await page.route('**/*',r=>{
   const req=r.request(),u=new URL(req.url());if(u.origin!==new URL(base).origin)return r.abort();
   if(u.pathname!=='/api/route-estimate')return r.continue();
   calls++;return r.fulfill({json:pilotManifest});
  });
  await page.addInitScript(({missing})=>{
   const items=Array.from({length:missing?4:12},(_,i)=>({id:'limit-'+i,title:'Safe stop '+(i+1),time:'',...(!missing||i!==1?{place:{id:'limit-'+i,name:'Safe stop '+(i+1),latitude:35.65+i*.001,longitude:139.67+i*.001}}:{})}));
   localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'safe-links',destination:'Tokyo',currency:'JPY',budget:5000,startDate:'2027-03-20',days:[{items}]}]));
  },{missing});
  await page.goto(base+'/trip/pip/safe-links');
  await openPlanPage(page,'Map');
  const planner=page.getByRole('region',{name:"Map of this day's confirmed stops"});
  await planner.getByRole('button',{name:'Walk',exact:true}).click();
  const show=planner.getByRole('button',{name:missing?'Check known connections':'Show route',exact:true});
  if(missing)assert.equal(await show.isEnabled(),true,'known connections are checked only on explicit user action');
  else {await show.click();await planner.getByText('Whole-day checks currently support up to 11 stops.',{exact:true}).waitFor();await openRouteDetails(page);}
  await planner.getByText('Other connections',{exact:true}).click();
  const links=planner.locator('ol.ww-route-day-details a');
  assert.equal(await links.count(),missing?1:11);
  if(missing)assert.match(await links.first().innerText(),/Safe stop 3 → Safe stop 4/);
  else assert.match(await links.last().innerText(),/Safe stop 11 → Safe stop 12/);
  assert.equal(await planner.getByRole('link',{name:'Open whole route in Google Maps',exact:true}).count(),0);
  await planner.getByText('This link skips intermediate stops. Your full itinerary stays in WanderWhiz.',{exact:true}).waitFor();
  assert.equal(calls,0,'fallback affordances never call the routing API');
  assert.equal(await page.locator('.leaflet-overlay-pane path').count(),0);
 }
});

test('duplicate adjacent map pins cannot poison the remaining uncovered road connections',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const calls=[];
 await page.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url());
  if(url.hostname==='tile.openstreetmap.org')return r.fulfill({status:200,contentType:'image/png',body:tile});
  if(url.origin!==new URL(base).origin)return r.abort();
  if(url.pathname!=='/api/route-estimate')return r.continue();
  if(req.method()==='GET')return r.fulfill({json:{version:1,regions:[],geoapifyFallback:{maxWaypoints:10}}});
  calls.push(req.postDataJSON());
  return r.fulfill({json:{status:'ok',coverage:'network',region:'geoapify',routes:[{totalSeconds:360,legs:[{
   mode:'CAR',durationSeconds:360,distance:400,route:null,from:{name:'Start'},to:{name:'End'},
   geometrySource:'street_network',legGeometry:{points:'gdtxEwtmsYnaAgFnk@yN'},
  }]}]}});
 });
 await page.addInitScript(()=>{
  const items=[[35.65,139.67],[35.65,139.67],[35.66,139.68],[35.67,139.69]].map(([latitude,longitude],i)=>({
   id:'p'+i,title:'Pinned stop '+i,time:'Morning',place:{id:'p'+i,name:'Pinned stop '+i,latitude,longitude}}));
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'duplicate-pin-day',destination:'Tokyo, Japan',
   currency:'JPY',budget:5000,startDate:'2026-12-17',days:[{items}]}]));
 });
 await page.goto(base+'/trip/pip/duplicate-pin-day');
 await openPlanPage(page,'Map');
 await page.getByRole('button',{name:'Drive',exact:true}).click();
 await page.getByRole('button',{name:'Show route',exact:true}).click();await openRouteDetails(page);
 await page.getByText('Some driving directions are ready',{exact:true}).waitFor();
 const planner=page.getByRole('region',{name:"Map of this day's confirmed stops"});
 await planner.getByText('Same map pin',{exact:true}).waitFor();
 assert.equal(await planner.getByText(/total travel, not counting stops/).count(),0);
 assert.deepEqual(calls.map(({origin,destination,waypoints})=>({origin,destination,waypoints})),[
  {origin:[35.65,139.67],destination:[35.66,139.68],waypoints:undefined},
  {origin:[35.66,139.68],destination:[35.67,139.69],waypoints:undefined},
 ]);
 assert.equal(await page.locator('path.ww-route-line-drive').count(),2);
});

test('rejected route, temporary service failure and local rate protection have distinct messages without automatic retry',async t=>{
 const browser=await chromium.launch({headless:true,...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}});
 t.after(()=>browser.close());
 for(const [response,expected] of [
  [{status:'no_verified_route',routes:[]},'We couldn’t map the whole drive'],
  [{status:'unavailable',routes:[]},'Route temporarily unavailable.'],
  [{status:'unavailable',routes:[],notice:'route_rate_limited'},'Too many route checks just now. Please wait a minute and try again.'],
  ['network','Check your internet connection and try again.'],
  ['gateway-timeout','Route unavailable: the check timed out.']
 ]){
  const page=await browser.newPage({viewport:{width:390,height:844}});
  let calls=0;
  await page.route('**/*',async r=>{
   const req=r.request(),url=new URL(req.url());
   if(url.hostname==='tile.openstreetmap.org')return r.fulfill({status:200,contentType:'image/png',body:tile});
   if(url.origin!==new URL(base).origin)return r.abort();
   if(url.pathname!=='/api/route-estimate')return r.continue();
   if(req.method()==='GET')return r.fulfill({json:{version:1,regions:[],geoapifyFallback:{maxWaypoints:10}}});
   calls++;if(response==='network')return r.abort('failed');
   if(response==='gateway-timeout')return r.fulfill({status:504});
   return r.fulfill({json:response});
  });
  await page.addInitScript(()=>{
   const items=[[48.86,2.33],[48.85,2.34],[48.86,2.35]].map(([latitude,longitude],i)=>({
    id:'p'+i,title:'Pinned stop '+i,time:'Morning',place:{id:'p'+i,name:'Pinned stop '+i,latitude,longitude}}));
   localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'failure-route-day',destination:'Paris, France',
    currency:'EUR',budget:500,startDate:'2027-01-17',days:[{items}]}]));
  });
  await page.goto(base+'/trip/pip/failure-route-day');
  await openPlanPage(page,'Map');
  await page.getByRole('button',{name:'Drive',exact:true}).click();
  await page.getByRole('button',{name:'Show route',exact:true}).click();await openRouteDetails(page);
  const planner=page.getByRole('region',{name:"Map of this day's confirmed stops"});
  await planner.locator('.ww-route-estimate-card').getByText(expected,{exact:false}).waitFor();
  assert.equal(calls,1,'no background retries or automatic new billable requests');
  assert.equal(await planner.getByText(/free routing allowance has been reached/).count(),0);
  assert.equal(await page.locator('path.ww-route-line-drive').count(),0);
  await page.close();
 }
});

test('an explicit road retry refreshes a deployment manifest that previously failed closed without reloading or charging a failed attempt',async t=>{
 const browser=await chromium.launch({headless:true,...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});t.after(()=>page.close());
 const origin=new URL(base).origin;let restored=false,gets=0,posts=0;
 await page.route('**/*',r=>{const req=r.request(),u=new URL(req.url());if(u.hostname==='tile.openstreetmap.org')return r.fulfill({status:200,contentType:'image/png',body:tile});if(u.origin!==origin)return r.abort();if(u.pathname!=='/api/route-estimate')return r.continue();
  if(req.method()==='GET'){gets++;return r.fulfill({json:restored?{version:1,regions:[],geoapifyFallback:{maxWaypoints:10}}:{version:1,regions:[],roadFallbackUnavailable:true}});}
  posts++;const data=req.postDataJSON();assert.equal(restored,true);assert.equal(data.mode,'walk');assert.equal(data.waypoints.length,1);
  const legs=[0,1].map(()=>({mode:'WALK',durationSeconds:120,distance:100,from:{name:'Start'},to:{name:'End'},route:null,geometrySource:'street_network',legGeometry:{points:'gdtxEwtmsYnaAgFnk@yN'}}));
  return r.fulfill({json:{status:'ok',coverage:'network',region:'geoapify',routes:[{totalSeconds:240,legs}]}});
 });
 await page.addInitScript(()=>{const items=[0,1,2].map(i=>({id:'recovery-'+i,title:'Fixture stop '+i,time:'Morning',estimate:null,place:{id:'recovery-'+i,name:'Fixture stop '+i,latitude:1.29+i*.001,longitude:103.85+i*.001}}));localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'manifest-recovery',destination:'Singapore',currency:'SGD',budget:5000,startDate:'2026-12-16',days:[{items}]}]));});
 await page.goto(base+'/trip/pip/manifest-recovery');
 await openPlanPage(page,'Map');
 await page.getByRole('button',{name:'Walk',exact:true}).click();
 const show=page.getByRole('button',{name:'Show route',exact:true});await show.click();await openRouteDetails(page);
 await page.getByText('Route configuration unavailable',{exact:true}).waitFor();assert.equal(gets,1);assert.equal(posts,0);
 restored=true;await show.click();await openRouteDetails(page);await page.getByText('Route for all 3 stops',{exact:true}).waitFor();
 assert.equal(gets,2,'explicit retry rechecks configuration');assert.equal(posts,1,'only the restored request consumes provider work');
 assert.equal(await page.locator('path.ww-route-line-walk').count(),2);
});

test('Sydney without confirmed consecutive pins prompts to confirm locations without calling route API',async t=>{
 const browser=await chromium.launch({headless:true,...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});t.after(()=>page.close());
 let calls=0;
 await page.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='tile.openstreetmap.org')return r.fulfill({status:200,contentType:'image/png',body:tile});
  if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname==='/api/route-estimate'){calls++;return r.abort();}
  return r.continue();
 });
 await page.addInitScript(()=>{
  const items=[{id:'p0',title:'Sydney Opera House',time:'09:00',place:{id:'p0',name:'Sydney Opera House',latitude:-33.8568,longitude:151.2153}},{id:'p1',title:'Unconfirmed stop',time:'10:00'}];
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'unlocated-sydney',destination:'Sydney, Australia',currency:'AUD',budget:500,startDate:'2027-01-17',days:[{items}]}]));
 });
 await page.goto(base+'/trip/pip/unlocated-sydney');
 await openPlanPage(page,'Map');
 await page.getByText('Confirm map locations for two consecutive stops in My Itinerary to plan a route.').waitFor();
 await page.getByRole('button',{name:/Show stops/}).click();await page.getByRole('button',{name:'Confirm in itinerary'}).click();await page.getByRole('region',{name:'Schedule'}).waitFor();await enterTripEdit(page);await page.getByLabel('Options for Unconfirmed stop',{exact:true}).click();await page.getByRole('button',{name:'Confirm map location for Unconfirmed stop'}).waitFor();
 assert.equal(await page.getByRole('link',{name:/Official transport information/}).count(),0);
 assert.equal(await page.locator('.leaflet-overlay-pane path').count(),0);
 assert.equal(calls,0);
});
