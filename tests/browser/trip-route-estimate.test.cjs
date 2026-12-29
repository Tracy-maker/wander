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

test('three route buttons, official timetable dialog, fallback, and no itinerary changes on desktop and phone',async t=>{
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
  await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
  await page.evaluate(()=>{
   const aside=document.createElement('aside');aside.className='pip-greeting';aside.id='synthetic-route-greeting';aside.textContent='A greeting that should not cover route controls';document.body.append(aside);
  });
  const greeting=page.locator('#synthetic-route-greeting');
  assert.equal(await greeting.isVisible(),true);
  await page.getByText('Numbered pins show your stop order.',{exact:false}).waitFor();
  assert.equal(await page.locator('.leaflet-overlay-pane path').count(),0,'default map must not draw straight stop connectors');

  const group=page.getByRole('group',{name:'Travel mode',exact:true});
  assert.deepEqual(await group.getByRole('button').allTextContents(),['Walk','Transit','Drive']);
  assert.equal(await group.getByRole('button',{name:'Transit'}).getAttribute('aria-pressed'),'true');
  await group.getByRole('button',{name:'Walk',exact:true}).click();
  await group.getByRole('button',{name:'Transit',exact:true}).click();
  assert.equal(coverageHits,0,'loading Map and switching modes make no coverage or route requests');
  assert.equal(seen.length,0);
  await page.getByRole('button',{name:'Show route',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Route could not be confirmed'});
  await page.getByText('We couldn’t confirm public transport for your selected date and time.',{exact:false}).waitFor();
  await page.getByText('Set the date and departure time there.',{exact:false}).waitFor();
  const direct=page.getByRole('link',{name:'Check in Google Maps',exact:true});
  await direct.waitFor();
  assert.match(await direct.getAttribute('href'),/travelmode=transit/);
  assert.equal(await greeting.isVisible(),false);
  assert.equal(await dialog.isVisible(),false,'an unverified route must not hide the map with an automatic dialog');
  await page.getByRole('button',{name:'Where to verify'}).click();
  await dialog.waitFor();
  assert.equal(await dialog.getByRole('link',{name:'Official transport information'}).getAttribute('href'),'https://www.gotokyo.org/en/plan/getting-around/');
  assert.equal(await page.locator('a[href*="developers.example.test"]').count(),0);
  assert.match(await dialog.getByRole('link',{name:'Check directions in Google Maps'}).getAttribute('href'),/travelmode=transit/);
  await page.keyboard.press('Escape');assert.equal(await dialog.isVisible(),false);
  await page.waitForFunction(()=>document.activeElement?.textContent?.trim()==='Show route');
  verifiedTransit=true;
  await page.getByRole('button',{name:'Show route',exact:true}).click();
  await page.getByText('About 38 min',{exact:true}).waitFor();
  assert.equal(await page.getByRole('dialog').count(),0,'a returned transit timetable should be immediately readable');
  await page.getByText('Some sections aren’t drawn because their exact path couldn’t be verified.',{exact:true}).waitFor();
  assert.equal(await page.locator('.leaflet-overlay-pane path').count(),0,'unverified rail geometry cannot produce a line');
  await page.getByText('Steps and transfers',{exact:true}).click();
  await page.getByText('RAIL Example Line: Start platform → End platform',{exact:true}).waitFor();
  await group.getByRole('button',{name:'Drive',exact:true}).click();
  assert.equal(await group.getByRole('button',{name:'Drive',exact:true}).getAttribute('aria-pressed'),'true');
  await group.getByRole('button',{name:'Walk',exact:true}).click();
  await page.getByRole('button',{name:'Show route',exact:true}).click();
  await page.getByText('About 15 min',{exact:true}).waitFor();
  await page.getByText('0.35 km',{exact:true}).waitFor();
  await page.getByText('This estimate arrives after the next planned stop.').waitFor();
  const line=page.locator('path.ww-route-line-walk');
  const outline=page.locator('path.ww-route-line-outline');
  assert.equal(await line.getAttribute('stroke'),'#9a3200');
  assert.equal(await outline.getAttribute('stroke'),'#fff');
  assert.ok(Number(await outline.getAttribute('stroke-width'))>Number(await line.getAttribute('stroke-width')));
  await page.getByRole('group',{name:'Route legend'}).getByText('Walk',{exact:true}).waitFor();
  assert.deepEqual(seen,['transit','transit','walk']);
  assert.equal(coverageHits,1,'only the first explicit Show route needs the coverage manifest');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const times=await page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0].days[0].items.map(s=>s.time));
  assert.deepEqual(times,['09:00','09:10']);
  const canvas=await page.locator('.ww-route-map-canvas').boundingBox();
  const panel=await page.getByRole('region',{name:'Travel estimate',exact:true}).boundingBox();
  assert.ok(canvas&&panel&&canvas.height>=280);
  assert.ok(panel.x>=canvas.x-1&&panel.x+panel.width<=canvas.x+canvas.width+1&&panel.y+panel.height<=canvas.y+2,'route controls are aligned above the uncluttered map at every width');
  const modeBoxes=await Promise.all((await group.getByRole('button').all()).map(button=>button.boundingBox()));
  assert.ok(modeBoxes.every(box=>Math.abs(box.y-modeBoxes[0].y)<=1&&Math.abs(box.width-modeBoxes[0].width)<=1&&box.height>=44&&box.height===modeBoxes[0].height));
  const styles=await group.getByRole('button').evaluateAll(buttons=>buttons.map(button=>{
   const css=getComputedStyle(button);return [css.fontSize,css.fontWeight,css.borderRadius,css.padding];
  }));
  assert.ok(styles.every(style=>JSON.stringify(style)===JSON.stringify(styles[0])));
  if(process.env.ROUTE_UI_EVIDENCE_DIR){
   await page.locator('.ww-route-map-layout').screenshot({path:process.env.ROUTE_UI_EVIDENCE_DIR+'/route-layout-'+viewport.width+'.png'});
  }
  const bookmarks=page.getByRole('navigation',{name:'My Plan bookmarks'});
  await bookmarks.getByRole('link',{name:'Day',exact:true}).click();
  await page.getByRole('list',{name:'Stops for this day'}).waitFor();
  assert.equal(await line.isVisible(),true,'Day shares already-verified geometry with Map');
  await bookmarks.getByRole('link',{name:'Map',exact:true}).click();
  await line.waitFor();
  assert.deepEqual(seen,['transit','transit','walk'],'view changes reuse the verified route instead of calling the service again');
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
  await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
  await page.getByRole('button',{name:'Walk',exact:true}).click();
  await page.getByRole('button',{name:'Show route',exact:true}).click();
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
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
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
 await page.getByText('Route for all 7 stops',{exact:true}).waitFor();
 assert.equal(requests.length,6,'one whole-day action checks all six sections');
 assert.ok(Math.abs(requests[5].destination[0]-35.652)<.0001);
 assert.equal(await page.locator('path.ww-route-line-walk').count(),6);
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
  await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
  await page.getByRole('button',{name:'Show route',exact:true}).click();
  await page.getByText('Routing coverage unavailable for this day',{exact:true}).waitFor();
  const missing=page.getByRole('list',{name:'Unverified connections'});
  assert.equal(await missing.isVisible(),false,'technical details are not shown by default');
  const direct=page.getByRole('link',{name:'Check in Google Maps',exact:true}).first();
  await direct.waitFor();
  const initial=new URL(await direct.getAttribute('href'));
  assert.equal(initial.searchParams.get('travelmode'),'transit');
  assert.ok(Math.abs(Number(initial.searchParams.get('destination').split(',')[0])-(lat+.002))<.00001,'direct link must not skip the first visit');
  assert.equal(await page.getByRole('combobox',{name:'Route stops',exact:true}).count(),0);
  const info=page.getByRole('link',{name:'Official transport information',exact:true});
  const details=page.getByText('Directions and transfers',{exact:true});
  await details.click();
  assert.equal(await missing.getByRole('listitem').count(),3);
  await missing.getByText('Test place 1 → Test place 2',{exact:true}).waitFor();
  if(official){await info.waitFor();assert.equal(new URL(await info.getAttribute('href')).hostname,official);}
  else assert.equal(await info.count(),0);
  const startToFinish=page.getByRole('link',{name:'Open start to finish in Google Maps',exact:true});
  const external=new URL(await startToFinish.getAttribute('href'));
  const [startLat,startLng]=external.searchParams.get('origin').split(',').map(Number);
  const [endLat,endLng]=external.searchParams.get('destination').split(',').map(Number);
  assert.ok(Math.abs(startLat-lat)<.00001&&Math.abs(startLng-lng)<.00001);
  assert.ok(Math.abs(endLat-(lat+.006))<.00001&&Math.abs(endLng-(lng+.006))<.00001);
  assert.equal(external.searchParams.get('travelmode'),'transit');
  assert.equal(external.searchParams.has('waypoints'),false);
  assert.equal(await startToFinish.getAttribute('target'),'_blank');
  await page.getByText('This link skips intermediate stops. Your full itinerary stays in WanderWhiz.',{exact:true}).waitFor();
  const google=page.getByRole('listitem').filter({hasText:'2. Test place 1 → 3. Test place 2'}).getByRole('link',{name:'Check in Google Maps',exact:true});
  const transitLeg=new URL(await google.getAttribute('href'));
  assert.equal(transitLeg.searchParams.get('travelmode'),'transit');
  assert.ok(Math.abs(Number(transitLeg.searchParams.get('origin').split(',')[0])-(lat+.002))<.00001);
  assert.ok(Math.abs(Number(transitLeg.searchParams.get('destination').split(',')[0])-(lat+.004))<.00001);
  assert.equal(await page.getByRole('link',{name:'Open whole route in Google Maps'}).count(),0);
  for(const [label,mode] of [['Walk','walking'],['Drive','driving']]){
    await page.getByRole('button',{name:label,exact:true}).click();
    await page.getByRole('button',{name:'Show route',exact:true}).click();
    await page.getByText('Route details',{exact:true}).click();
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

test('Australian public transport unavailable still exposes official operator and correct first connection',async t=>{
 const browser=await chromium.launch({headless:true,...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}});t.after(()=>browser.close());
 const places=[
  ['Sydney, Australia',-33.87,151.21,'https://transportnsw.info/trip',false],
  ['Perth, Australia',-31.95,115.86,'https://www.transperth.wa.gov.au/Journey-Planner/JourneyPlanner',true],
  ['Darwin, Australia',-12.46,130.84,'https://nt.gov.au/driving/public-transport-cycling/public-buses/online-journey-planner',false],
  ['Melbourne, Australia',-37.81,144.96,'https://transport.vic.gov.au/journey',true],
  ['Adelaide, Australia',-34.92,138.60,'https://www.adelaidemetro.com.au/plan-a-trip/plan-my-journey',false],
  ['Brisbane, Australia',-27.47,153.02,'https://jp.translink.com.au/plan-your-journey/journey-planner',false],
 ];
 for(const width of [390,1280])for(const [city,lat,lng,official,configured] of places){
  const page=await browser.newPage({viewport:{width,height:844}});try{
   await isolateForecast(page);
   let post=0;
   await page.route('**/api/route-estimate',r=>{
    if(r.request().method()==='GET')return r.fulfill({json:{version:1,regions:configured?[{id:'test-metro',bounds:[lat-.1,lat+.1,lng-.1,lng+.1],modes:['transit']}]:[]}});
    post++; assert.equal(r.request().postDataJSON().mode,'transit'); return r.fulfill({json:{status:'no_verified_route',routes:[]}});
   });
   await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:tile}));
   await page.addInitScript(({city,lat,lng})=>{
    const items=[0,1,2].map(i=>({id:'p'+i,title:'Test place '+i,time:['10:00','12:00','14:00'][i],estimate:null,place:{id:'p'+i,name:'Test place '+i,latitude:lat+.002*i,longitude:lng+.002*i}}));
    localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'au-transit',destination:city,currency:'AUD',budget:500,startDate:'2026-12-29',days:[{items}]}]));
   },{city,lat,lng});
   await page.goto(base+'/trip/pip/au-transit');
   await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
   await page.getByRole('button',{name:'Show route',exact:true}).click();
   const info=page.getByRole('link',{name:'Official transport information',exact:true}).first();
   await info.waitFor(); assert.equal(await info.getAttribute('href'),official,city);
   await page.getByText('Set the date and departure time there.',{exact:false}).first().waitFor();
   const link=new URL(await page.getByRole('link',{name:'Check in Google Maps',exact:true}).first().getAttribute('href'));
   assert.equal(link.searchParams.get('travelmode'),'transit');
   assert.ok(Math.abs(Number(link.searchParams.get('origin').split(',')[0])-lat)<.00001);
   assert.ok(Math.abs(Number(link.searchParams.get('destination').split(',')[0])-(lat+.002))<.00001);
   assert.equal(await page.locator('path.ww-route-line-transit').count(),0);
   assert.equal(await page.getByText(/About \d+ min total travel/).count(),0);
   assert.equal(post>0,configured,city);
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
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
 await page.getByRole('button',{name:'Drive',exact:true}).click();
 await page.getByText('Route options',{exact:true}).click();
 await page.getByLabel('Leave at').fill('10:15');
 await page.getByRole('button',{name:'Show route',exact:true}).click();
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
  await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
  await page.getByRole('button',{name:'Walk',exact:true}).click();
  await page.getByRole('button',{name:'Show route',exact:true}).click();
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
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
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
 const planner=page.getByRole('region',{name:'Travel estimate'});
 assert.equal(await planner.getByText(/Checking route…/).count(),0,'old query must not leave a loading status');
 release();
 await request.response().catch(()=>null);
 assert.equal(await page.locator('path.ww-route-line-drive').count(),0);
 assert.equal(await planner.getByText(/About 5 min/).count(),0);
});

test('whole-day transit chains the actual arrival and skips impossible downstream legs',async t=>{
 const browser=await chromium.launch({headless:true,...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}});
 t.after(()=>browser.close());
 for(const missingArrival of [false,true]){
  const page=await browser.newPage({viewport:{width:1260,height:900}});t.after(()=>page.close());
  const requests=[];
  await page.route('**/*',r=>{
   const req=r.request(),u=new URL(req.url());
   if(u.hostname==='tile.openstreetmap.org')return r.fulfill({status:200,contentType:'image/png',body:tile});
   if(u.origin!==new URL(base).origin)return r.abort();
   if(u.pathname!=='/api/route-estimate')return r.continue();
   if(req.method()==='GET')return r.fulfill({json:pilotManifest});
   const request=req.postDataJSON();requests.push(request);
   const arriveAt=requests.length===1?(missingArrival?undefined:'2026-12-16T09:25:07+09:00'):'2026-12-16T10:27:00+09:00';
   return r.fulfill({json:{status:'ok',routes:[{arriveAt,totalSeconds:1507,legs:[{mode:'RAIL',from:{name:'A station'},to:{name:'B station'},route:{shortName:'Virtual Fixture Line'},geometrySource:'stop_sequence_only'}]}]}});
  });
  await page.addInitScript(()=>{
   const items=[0,1,2].map(i=>({id:'s'+i,title:'Travel stop '+(i+1),time:i===1?'09:30–10:00':'',place:{id:'s'+i,name:'Travel stop '+(i+1),latitude:35.66+.004*i,longitude:139.67+.004*i}}));
   localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'transit-connection',destination:'Tokyo',currency:'JPY',budget:5000,startDate:'2026-12-16',days:[{items}]}]));
  });
  await page.goto(base+'/trip/pip/transit-connection');
  await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
  await page.getByRole('button',{name:'Show route',exact:true}).click();
  if(missingArrival){
   await page.getByText('Only part of the day could be verified',{exact:true}).waitFor();
   assert.equal(await page.getByText(/total travel, not counting stops/).count(),0);
   await page.getByText('Directions and transfers',{exact:true}).click();
   await page.getByText(/previous leg did not confirm a usable same-day connection/).waitFor();
   assert.deepEqual(requests.map(r=>r.time),['09:00']);
  }else{
   await page.getByText('Route for all 3 stops',{exact:true}).waitFor();
   await page.getByText('Directions and transfers',{exact:true}).click();
   await page.getByText(/Search from 10:00/).waitFor();
   assert.deepEqual(requests.map(r=>r.time),['09:00','10:00']);
   assert.deepEqual(requests[0].destination,requests[1].origin);
  }
 }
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
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
 await page.getByRole('button',{name:label,exact:true}).click();
 await page.getByRole('button',{name:'Show route',exact:true}).click();
 if(dailyLimit){
  const planner=page.getByRole('region',{name:'Travel estimate'});
  await planner.getByText(/Today’s free routing allowance has been reached. Please try again tomorrow. You can still explore destinations and view previously saved routes./).waitFor();
  await planner.getByRole('link',{name:'Open whole route in Google Maps',exact:true}).waitFor();
  assert.equal(await planner.getByText(/total travel, not counting stops/).count(),0);
  assert.equal(calls.length,1,'daily-limit result does not trigger a retry or other native legs');
  return;
 }
 await page.getByText('Route for all 3 stops',{exact:true}).waitFor();
 await page.getByText('About 12 min total travel, not counting stops · 0.80 km.',{exact:true}).waitFor();
 const planner=page.getByRole('region',{name:'Travel estimate'});
 assert.equal(await planner.getByRole('link',{name:'Geoapify',exact:true}).getAttribute('href'),'https://www.geoapify.com/');
 assert.equal(await planner.getByRole('link',{name:'OpenStreetMap contributors',exact:true}).getAttribute('href'),'https://www.openstreetmap.org/copyright');
 assert.deepEqual(calls,[{origin:[-31.95,115.86],destination:[-31.97,115.88],waypoints:[[-31.96,115.87]],date,time:'09:00',mode}]);
});

test('global provider transit is a path estimate, not a timetable; checks each ordered leg including hotel loop',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const calls=[];
 await page.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url());
  if(url.hostname==='tile.openstreetmap.org')return r.fulfill({status:200,contentType:'image/png',body:tile});
  if(url.origin!==new URL(base).origin)return r.abort();
  if(url.pathname!=='/api/route-estimate')return r.continue();
  if(req.method()==='GET')return r.fulfill({json:{version:1,regions:[],geoapifyFallback:{maxWaypoints:10,transit:true}}});
  calls.push(req.postDataJSON());
  return r.fulfill({json:{status:'ok',region:'geoapify',scheduleBased:false,routes:[{totalSeconds:420,legs:[{
   mode:'TRANSIT',distance:1400,from:{name:'Start'},to:{name:'Destination'},route:null,
   transitInstructions:['Take the train'],geometrySource:'transit_provider',legGeometry:{points:'gdtxEwtmsYnaAgFnk@yN'}
  }]}]}});
 });
 await page.addInitScript(()=>{
  const items=[['Start',45.50,-73.56],['Museum',45.51,-73.57],['Return',45.50,-73.56]].map(([name,latitude,longitude],i)=>({id:'i'+i,title:name,time:'Morning',place:{id:'i'+i,name,latitude,longitude}}));
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'transit-global',destination:'Montréal, Canada',currency:'CAD',budget:500,startDate:'2027-03-20',days:[{items}]}]));
 });
 await page.goto(base+'/trip/pip/transit-global');
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
 await page.getByRole('button',{name:'Show route',exact:true}).click();
 await page.getByText('Transit paths for all 3 stops',{exact:true}).waitFor();
 await page.getByText(/planning estimates, not verified timetables/).waitFor();
 assert.equal(await page.getByText(/total travel, not counting stops/).count(),0);
 assert.equal(await page.getByText(/Arrive around/).count(),0);
 assert.equal(await page.locator('path.ww-route-line-transit').count(),2);
 assert.deepEqual(calls.map(r=>r.mode),['transit','transit']);
 assert.deepEqual(calls[0].origin,calls[1].destination);
 await page.getByText('Directions and transfers',{exact:true}).click();
 assert.equal(await page.getByText('Take the train',{exact:true}).count(),2);
});

test('editing a stop time invalidates a timetable without consuming another request until Show route',async t=>{
 const browser=await chromium.launch({headless:true,...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});t.after(()=>page.close());
 const requests=[];
 await page.route('**/*',r=>{
  const req=r.request(),u=new URL(req.url());if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname!=='/api/route-estimate')return r.continue();
  if(req.method()==='GET')return r.fulfill({json:pilotManifest});
  const request=req.postDataJSON();requests.push(request);
  return r.fulfill({json:{status:'ok',routes:[{arriveAt:'2027-03-20T'+(request.origin[0]===35.66?'09:25:10':'12:30:00')+'+09:00',totalSeconds:1200,legs:[{mode:'RAIL',from:{name:'A'},to:{name:'B'},route:{shortName:'Fixture Line'},geometrySource:'operator_shape',legGeometry:{points:'gdtxEwtmsYnaAgFnk@yN'}}]}]}});
 });
 await page.addInitScript(()=>{
  const items=[0,1,2].map(i=>({id:'time-'+i,title:'Timed stop '+(i+1),time:i===1?'10:00':'',place:{id:'time-'+i,name:'Timed stop '+(i+1),latitude:35.66+i*.004,longitude:139.67+i*.004}}));
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'time-route',destination:'Tokyo',currency:'JPY',budget:5000,startDate:'2027-03-20',days:[{items}]}]));
 });
 await page.goto(base+'/trip/pip/time-route');
 const nav=page.getByRole('navigation',{name:'My Plan bookmarks'});
 await nav.getByRole('link',{name:'Map',exact:true}).click();
 await page.getByRole('button',{name:'Show route',exact:true}).click();
 await page.getByText('Route for all 3 stops',{exact:true}).waitFor();
 assert.deepEqual(requests.map(r=>r.time),['09:00','10:00']);
 assert.equal(await page.locator('path.ww-route-line-transit').count(),2);
 await nav.getByRole('link',{name:'Day',exact:true}).click();
 await page.getByLabel('Options for Timed stop 2',{exact:true}).click();
 await page.getByRole('button',{name:'Edit stop',exact:true}).click();
 await page.getByLabel('Time (optional)').fill('12:00');
 await page.getByRole('button',{name:'Save stop',exact:true}).click();
 await nav.getByRole('link',{name:'Map',exact:true}).click();
 await page.getByText('Schedule changed. Check the route again.',{exact:true}).waitFor();
 assert.equal(await page.getByText('Route for all 3 stops',{exact:true}).count(),0);
 assert.equal(await page.locator('path.ww-route-line-transit').count(),0);
 assert.equal(requests.length,2,'editing a planned time must not issue another route request');
 await page.getByRole('button',{name:'Show route',exact:true}).click();
 await page.getByText('Route for all 3 stops',{exact:true}).waitFor();
 assert.deepEqual(requests.map(r=>r.time),['09:00','10:00','12:00']);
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
  await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
  const planner=page.getByRole('region',{name:'Travel estimate'});
  await planner.getByRole('button',{name:'Walk',exact:true}).click();
  const show=planner.getByRole('button',{name:missing?'Check known connections':'Show route',exact:true});
  if(missing)assert.equal(await show.isEnabled(),true,'known connections are checked only on explicit user action');
  else {await show.click();await planner.getByText('Whole-day checks currently support up to 11 stops.',{exact:true}).waitFor();}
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
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
 await page.getByRole('button',{name:'Drive',exact:true}).click();
 await page.getByRole('button',{name:'Show route',exact:true}).click();
 await page.getByText('Some driving directions are ready',{exact:true}).waitFor();
 const planner=page.getByRole('region',{name:'Travel estimate'});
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
  await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
  await page.getByRole('button',{name:'Drive',exact:true}).click();
  await page.getByRole('button',{name:'Show route',exact:true}).click();
  const planner=page.getByRole('region',{name:'Travel estimate'});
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
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click({timeout:8000});
 await page.getByRole('button',{name:'Walk',exact:true}).click();
 const show=page.getByRole('button',{name:'Show route',exact:true});await show.click();
 await page.getByText('Route configuration unavailable',{exact:true}).waitFor();assert.equal(gets,1);assert.equal(posts,0);
 restored=true;await show.click();await page.getByText('Route for all 3 stops',{exact:true}).waitFor();
 assert.equal(gets,2,'explicit retry rechecks configuration');assert.equal(posts,1,'only the restored request consumes provider work');
 assert.equal(await page.locator('path.ww-route-line-walk').count(),2);
});

test('Sydney without confirmed consecutive pins shows official transit information without calling route API',async t=>{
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
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
 const link=page.getByRole('link',{name:'Official transport information · Transport for NSW'});
 await link.waitFor();
 assert.equal(await link.getAttribute('href'),'https://transportnsw.info/trip');
 assert.equal(await page.locator('.leaflet-overlay-pane path').count(),0);
 assert.equal(calls,0);
});
