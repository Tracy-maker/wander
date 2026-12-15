const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');
// Isolate routing tests from current forecasts; weather alerts have independent browser tests.
const isolateForecast=page=>page.route('**/v1/forecast*',r=>r.fulfill({status:503,json:{error:'Unneeded live forecast in route fixture'}}));
const tile=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+AULsAAAAASUVORK5CYII=','base64');

test('three route buttons, official timetable dialog, fallback, and no itinerary changes on desktop and phone',async t=>{
 const browser=await chromium.launch({headless:true,...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}});
 t.after(()=>browser.close());
 for(const viewport of [{width:1260,height:900},{width:390,height:844},{width:320,height:650}]){
  const page=await browser.newPage({viewport});t.after(()=>page.close());
  await isolateForecast(page);
  const seen=[];
  await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:tile}));
  await page.route('**/api/route-estimate',r=>{
   const sent=r.request().postDataJSON();seen.push(sent.mode);
   return r.fulfill({json:sent.mode==='transit'?{status:'no_verified_route',routes:[]}:{status:'ok',routes:[{totalSeconds:900,arriveAt:'2026-12-16T09:15:00+09:00',
    legs:[{mode:'WALK',from:{name:'Start'},to:{name:'End'},route:null,geometrySource:'street_network',legGeometry:{points:'gdtxEwtmsYnaAgFnk@yN'},start:{scheduledTime:'2026-12-16T09:00:00+09:00'},end:{scheduledTime:'2026-12-16T09:15:00+09:00'}}]}]}});
  });
  // New context; use known pins near the reported west Tokyo corridor, not user data.
  await page.addInitScript(()=>{
   if(localStorage.getItem('route-fixture'))return;
   localStorage.setItem('route-fixture','yes');
   const items=[['Shimokitazawa',35.66164,139.66684],['Sangenjaya',35.64388,139.67053]].map(([name,latitude,longitude],i)=>({id:'r'+i,title:name,time:i?'09:10':'09:00',estimate:null,place:{id:'r'+i,name,latitude,longitude}}));
   localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'route-check',destination:'Tokyo',currency:'JPY',budget:5000,startDate:'2026-12-16',days:[{items}]}]));
  });
  await page.goto(base+'/trip/pip/route-check');
  if(viewport.width<700)await page.getByRole('button',{name:'Map',exact:true}).click();
  await page.evaluate(()=>{
   const aside=document.createElement('aside');aside.className='pip-greeting';aside.id='synthetic-route-greeting';aside.textContent='A greeting that should not cover route controls';document.body.append(aside);
  });
  const greeting=page.locator('#synthetic-route-greeting');
  assert.equal(await greeting.isVisible(),true);
  await page.getByText('Numbered pins show your stop order.',{exact:false}).waitFor();
  assert.equal(await page.locator('.leaflet-overlay-pane path').count(),0,'default map must not draw straight stop connectors');
  await page.getByRole('button',{name:'Show a route'}).click();
  assert.equal(await greeting.isVisible(),false);

  const group=page.getByRole('group',{name:'Travel mode',exact:true});
  assert.deepEqual(await group.getByRole('button').allTextContents(),['Walk','Public transport','Drive']);
  assert.equal(await group.getByRole('button',{name:'Public transport'}).getAttribute('aria-pressed'),'true');
  await page.getByRole('button',{name:'Check route',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Route could not be confirmed'});
  await dialog.waitFor();
  assert.equal(await dialog.getByRole('link',{name:'Check Odakyu Bus timetables'}).getAttribute('href'),'https://www.odakyubus.co.jp/');
  assert.match(await dialog.getByRole('link',{name:'Check directions in Google Maps'}).getAttribute('href'),/travelmode=transit/);
  await page.keyboard.press('Escape');assert.equal(await dialog.isVisible(),false);
  await page.waitForFunction(()=>document.activeElement?.textContent?.trim()==='Check route');
  await group.getByRole('button',{name:'Drive',exact:true}).click();
  assert.equal(await group.getByRole('button',{name:'Drive',exact:true}).getAttribute('aria-pressed'),'true');
  await group.getByRole('button',{name:'Walk',exact:true}).click();
  await page.getByRole('button',{name:'Check route',exact:true}).click();
  await page.getByText('About 15 min',{exact:true}).waitFor();
  await page.getByText('This estimate arrives after the next planned stop.').waitFor();
  const line=page.locator('path.ww-route-line-walk');
  const outline=page.locator('path.ww-route-line-outline');
  assert.equal(await line.getAttribute('stroke'),'#9a3200');
  assert.equal(await outline.getAttribute('stroke'),'#fff');
  assert.ok(Number(await outline.getAttribute('stroke-width'))>Number(await line.getAttribute('stroke-width')));
  await page.getByRole('group',{name:'Route legend'}).getByText('Walk',{exact:true}).waitFor();
  assert.deepEqual(seen,['transit','walk']);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const times=await page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0].days[0].items.map(s=>s.time));
  assert.deepEqual(times,['09:00','09:10']);
  const mobile=viewport.width<700;
  const canvas=await page.locator('.ww-route-map-canvas').boundingBox();
  const panel=await page.getByRole('region',{name:'Travel estimate',exact:true}).boundingBox();
  assert.ok(canvas&&panel&&canvas.height>=280);
  if(mobile)assert.ok(canvas.y>=panel.y+panel.height-2);
  else assert.ok(canvas.x>=panel.x+panel.width-2);
  const modeBoxes=await Promise.all((await group.getByRole('button').all()).map(button=>button.boundingBox()));
  assert.ok(modeBoxes.every(box=>Math.abs(box.y-modeBoxes[0].y)<=1));
  if(process.env.ROUTE_UI_EVIDENCE_DIR){
   await page.locator('.ww-route-map-layout').screenshot({path:process.env.ROUTE_UI_EVIDENCE_DIR+'/route-layout-'+viewport.width+'.png'});
  }
  await page.getByRole('button',{name:'Close route planner',exact:true}).click();
  assert.equal(await page.getByRole('group',{name:'Travel mode',exact:true}).count(),0);
  if(!mobile)await page.getByRole('list',{name:'Stops for this day'}).waitFor();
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
  if(viewport.width<700)await page.getByRole('button',{name:'Map',exact:true}).click();
  await page.getByRole('button',{name:'Show a route'}).click();
  await page.getByRole('button',{name:'Walk',exact:true}).click();
  await page.getByRole('button',{name:'Suggest stop order'}).click();
  await page.getByText(/Suggested order.*min less travel/).waitFor();
  assert.deepEqual(await getOrder(),[['r0','08:45'],['r1','Morning'],['r2','Morning'],['r3','12:00']]);
  await page.getByRole('button',{name:'Apply suggested order'}).click();
  assert.deepEqual(await getOrder(),[['r0','08:45'],['r2','Morning'],['r1','Morning'],['r3','12:00']]);
 }
});

test('seven pinned stops expose six legs, including an added restroom, without drawing unchecked legs',async t=>{
 const browser=await chromium.launch({headless:true,...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});
 await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:tile}));
 const requests=[];
 await page.route('**/api/route-estimate',r=>{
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
 await page.getByRole('button',{name:'Map',exact:true}).click();
 await page.getByRole('button',{name:'Show a route'}).click();
 await page.getByText('1 → 2 → 3 → 4 → 5 → 6 → 7',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Check whole day',exact:true}).isVisible(),true);
 assert.equal(await page.getByLabel('Leave at',{exact:true}).isVisible(),false);
 assert.equal(await page.getByRole('combobox',{name:'Route stops'}).isVisible(),false);
 await page.getByText('Check one section',{exact:true}).click();
 const picker=page.getByRole('combobox',{name:'Route stops'});
 assert.equal(await picker.locator('option').count(),6);
 await page.getByText('Leg 1 of 6',{exact:true}).waitFor();
 const nav=page.getByRole('group',{name:'Move between route legs'});
 await nav.getByRole('button',{name:'Next leg',exact:true}).click();
 await page.getByText('Leg 2 of 6',{exact:true}).waitFor();
 await nav.getByRole('button',{name:'Previous',exact:true}).click();
 await page.getByText('Leg 1 of 6',{exact:true}).waitFor();
 await picker.selectOption('5');
 await page.getByText('Leg 6 of 6',{exact:true}).waitFor();
 assert.match(await picker.locator('option:checked').textContent(),/Public restroom/);
 assert.equal(requests.length,0);
 assert.equal(await page.locator('.leaflet-overlay-pane path').count(),0);
 await page.getByRole('button',{name:'Walk',exact:true}).click();
 await page.getByRole('button',{name:'Check route',exact:true}).click();
 await page.getByText('About 6 min',{exact:true}).waitFor();
 assert.equal(requests.length,1);
 assert.ok(Math.abs(requests[0].origin[0]-35.65)<.0001);
 assert.ok(Math.abs(requests[0].destination[0]-35.652)<.0001);
 assert.equal(await page.locator('path.ww-route-line-walk').count(),1);
 await page.getByText('Check one section',{exact:true}).click();
 await page.getByRole('button',{name:'Check whole day',exact:true}).click();
 await page.getByText('Day route: 6 of 6 legs checked',{exact:true}).waitFor();
 assert.equal(requests.length,7,'one whole-day action checks all six sections');
 assert.equal(await page.locator('path.ww-route-line-walk').count(),6);
});


test('international stops expose per-mode external directions without inventing route lines or times',async t=>{
 const browser=await chromium.launch({headless:true,...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}});t.after(()=>browser.close());
 for(const [city,lat,lng,official] of [
  ['Helsinki, Finland',60.17,24.94,'HSL journey planner'],
  ['Auckland, New Zealand',-36.85,174.77,'Auckland Transport journey planner'],
  ['Singapore',1.29,103.85,'Singapore LTA journey planner'],
  ['Buenos Aires, Argentina',-34.60,-58.38,null],
  ['Cape Town, South Africa',-33.925,18.425,null],
  ['Toronto, Canada',43.65,-79.38,null],
 ]){
  const page=await browser.newPage({viewport:{width:390,height:844}});t.after(()=>page.close());
  await isolateForecast(page);
  let requests=0;
  await page.route('**/api/route-estimate',r=>{requests++;return r.abort();});
  await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:tile}));
  await page.addInitScript(({city,lat,lng})=>{
   const items=[0,1,2].map(i=>({id:'p'+i,title:'Test place '+i,time:'Morning',estimate:null,place:{id:'p'+i,name:'Test place '+i,latitude:lat+.002*i,longitude:lng+.002*i}}));
   localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'travel-link',destination:city,currency:'AUD',budget:5000,startDate:'2026-12-16',days:[{items}]}]));
  },{city,lat,lng});
  await page.goto(base+'/trip/pip/travel-link');
  await page.getByRole('button',{name:'Map',exact:true}).click();
  await page.getByRole('button',{name:'Show a route'}).click();
  await page.getByText('WanderWhiz can’t verify this route yet.',{exact:false}).waitFor();
  const google=page.getByRole('link',{name:'Open directions in Google Maps'});
  assert.equal(new URL(await google.getAttribute('href')).searchParams.get('travelmode'),'transit');
  if(official)await page.getByRole('link',{name:official,exact:true}).waitFor();
  await page.getByRole('button',{name:'Next leg',exact:true}).click();
  await page.getByText('Leg 2 of 2',{exact:true}).waitFor();
  for(const [label,mode] of [['Walk','walking'],['Drive','driving']]){
    await page.getByRole('button',{name:label,exact:true}).click();
    const url=new URL(await google.getAttribute('href'));
    assert.equal(url.searchParams.get('travelmode'),mode);
    assert.ok(Math.abs(Number(url.searchParams.get('origin').split(',')[0])-(lat+.002))<.00001);
  }
  assert.equal(requests,0);
  assert.equal(await page.locator('.leaflet-overlay-pane path').count(),0);
  assert.equal(await page.getByRole('button',{name:'Check route',exact:true}).count(),0);
 }
});

test('appending a stop recalculates both the old and new legs; inserting one recalculates every leg again',async t=>{
 const browser=await chromium.launch({headless:true,...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});
 await isolateForecast(page);
 const calls=[];
 await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:tile}));
 await page.route('**/api/route-estimate',r=>{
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
 await page.getByRole('button',{name:'Map',exact:true}).click();
 await page.getByRole('button',{name:'Show a route'}).click();
 await page.getByRole('button',{name:'Drive',exact:true}).click();
 await page.getByText('Route options',{exact:true}).click();
 await page.getByLabel('Leave at').fill('10:15');
 await page.getByRole('button',{name:'Check route',exact:true}).click();
 await page.getByText('About 10 min',{exact:true}).waitFor();
 assert.equal(calls.length,1);
 await edit(2,'appended',35.64);
 await page.getByText('Day route: 2 of 2 legs checked',{exact:true}).waitFor();
 await page.getByText('About 4 min total travel, not counting stops.',{exact:true}).waitFor();
 assert.equal(calls.length,3);
 assert.deepEqual(calls.slice(1).map(r=>[r.origin[0],r.destination[0]]).sort(),[[35.65,35.64],[35.66,35.65]]);
 assert.ok(calls.slice(1).every(r=>r.mode==='car'&&r.time==='10:15'));
 assert.equal(await page.locator('path.ww-route-line-drive').count(),2);
 await edit(1,'inserted',35.658);
 await page.getByText('Day route: 3 of 3 legs checked',{exact:true}).waitFor();
 assert.equal(calls.length,6);
 assert.deepEqual(calls.slice(3).map(r=>[r.origin[0],r.destination[0]]).sort(),[[35.65,35.64],[35.658,35.65],[35.66,35.658]]);
 assert.equal(await page.getByRole('button',{name:'Drive',exact:true}).getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('path.ww-route-line-drive').count(),3);
 await page.getByText('Check one section',{exact:true}).click();
 await page.getByRole('button',{name:'Next leg',exact:true}).click();
 assert.equal(calls.length,6,'inspecting a cached section does not request the route again');
 assert.equal(await page.locator('path.ww-route-line-drive').count(),3,'keep the full route drawn while inspecting a section');
 await page.getByRole('group',{name:'Move between route legs'}).getByRole('button',{name:'Previous',exact:true}).click();
 const picker=page.getByRole('combobox',{name:'Route stops'});
 assert.match(await picker.locator('option:checked').textContent(),/New restroom inserted/);
 const ids=await page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0].days[0].items.map(x=>x.id));
 assert.deepEqual(ids,['a','inserted','b','appended']);
});
