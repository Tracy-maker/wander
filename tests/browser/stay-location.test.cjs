const {openMenu}=require('./my-plan-navigation.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
const origin=new URL(base);
if(!['localhost','127.0.0.1'].includes(origin.hostname))throw Error('Local server required');
for(const width of [320,1280])test('Accommodation searches name and address, confirms without coordinates, and preserves unconfirmed manual data at '+width,async()=>{
 const browser=await chromium.launch();
 try {
 const p=await browser.newPage({viewport:{width,height:900}});p.setDefaultTimeout(15000);
 const requests=[];
 const feature=(id,props,lat=48.85,lng=2.35)=>({geometry:{type:'Point',coordinates:[lng,lat]},properties:{osm_type:'N',osm_id:id,osm_key:'tourism',osm_value:'hotel',name:'Hotel des Fleurs',housenumber:'12',street:'Rue de Rivoli',city:'Paris',country:'France',countrycode:'FR',...props}});
 await p.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='photon.komoot.io'&&u.pathname.startsWith('/api')){
   requests.push(u.searchParams.get('q'));
   if(u.searchParams.get('q').includes('No result'))return r.fulfill({status:503,headers:{'Access-Control-Allow-Origin':'*'},body:'unavailable'});
   const features=u.searchParams.get('q').includes('Rue de Seine')?[feature(8,{name:undefined,osm_key:'place',osm_value:'house',street:'Rue de Seine',housenumber:'7'},48.856,2.336)]:[feature(1,{}),feature(2,{countrycode:'US'}),feature(3,{street:'Rue des Arts',housenumber:'43'},48.859,2.351)];
   return r.fulfill({json:{features},headers:{'Access-Control-Allow-Origin':'*'}});
  }
  if(u.origin!==origin.origin)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({status:503,json:{error:'fixture offline'}});return r.continue();
 });
 await p.addInitScript(()=>{if(localStorage.getItem('stay-search-fixture'))return;localStorage.setItem('stay-search-fixture','1');localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'hotel-search',name:'Paris visit',destination:'Paris, France',startDate:'2030-01-01',budget:2000,currency:'AUD',createdAt:'2026-12-21T00:00:00Z',days:[{items:[]},{items:[]},{items:[]},{items:[]}]}]));});
 await p.goto(base+'/trip/pip/hotel-search?date=2030-01-02');
 await openMenu(p,'Add stop');await p.getByRole('button',{name:/^(?:Add )?stay & transport$/i}).click();
 const dialog=p.getByRole('dialog',{name:'Stay & transport'});
 await dialog.getByRole('button',{name:'Add accommodation',exact:true}).click();
 let form=dialog.getByRole('form',{name:'Add accommodation'});
 assert.equal(await form.getByLabel('Check-in date').inputValue(),'2030-01-02');assert.equal(await form.getByLabel('Checkout date').inputValue(),'2030-01-04');
 assert.equal(await form.getByLabel('Latitude').isVisible(),false);
 await form.getByText('Times, map, estimate and notes',{exact:true}).click();assert.equal(await form.getByLabel('Currency').inputValue(),'EUR');
 await form.getByLabel('Hotel name').fill('Hotel des Fleurs');await form.getByRole('button',{name:'Find hotel'}).click();
 const options=form.getByLabel('Location search results');await options.getByRole('button',{name:/43 Rue des Arts/}).waitFor();assert.equal(await options.getByRole('button').count(),2);
 await options.getByRole('button',{name:/43 Rue des Arts/}).click();assert.match(await form.getByLabel('Address (optional)').inputValue(),/43 Rue des Arts/);assert.equal(await form.getByLabel('Latitude').isVisible(),false);
 await form.getByRole('button',{name:'Save accommodation'}).click();await dialog.getByText('Hotel des Fleurs · 2030-01-02 to 2030-01-04',{exact:true}).click();await dialog.getByText('Map location confirmed',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'Add accommodation',exact:true}).click();form=dialog.getByRole('form',{name:'Add accommodation'});
 await form.getByLabel('Hotel name').fill('My apartment');await form.getByLabel('Address (optional)').fill('7 Rue de Seine');await form.getByRole('button',{name:'Find address'}).click();await form.getByRole('button',{name:/Address result.*7 Rue de Seine/}).click();assert.equal(await form.getByLabel('Hotel name').inputValue(),'My apartment');
 await form.getByLabel('Check-in date').fill('2030-01-04');await form.getByLabel('Checkout date').fill('2030-01-05');await form.getByRole('button',{name:'Save accommodation'}).click();
 await dialog.getByRole('button',{name:'Add accommodation',exact:true}).click();form=dialog.getByRole('form',{name:'Add accommodation'});
 await form.getByLabel('Hotel name').fill('No result');await form.getByRole('button',{name:'Find hotel'}).click();await form.getByText(/Location search is unavailable/).waitFor();
 await form.getByLabel('Check-in date').fill('2030-01-05');await form.getByLabel('Checkout date').fill('2030-01-06');await form.getByRole('button',{name:'Save accommodation'}).click();
 assert.equal(requests.length,3,'one explicit call per search and none on typing');
 const stays=await p.evaluate(()=>JSON.parse(Object.entries(localStorage).find(([key])=>key.startsWith('wander.trip.stays.v1.guest:hotel-search'))[1]).stays);
 assert.deepEqual(stays.map(s=>[s.name,s.point?.latitude??null,s.point?.longitude??null]),[['Hotel des Fleurs',48.859,2.351],['My apartment',48.856,2.336],['No result',null,null]]);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }finally{await browser.close();}
});

test('a user can explicitly select an accommodation map position without geocoding or coordinates',async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage({viewport:{width:1280,height:900}});page.setDefaultTimeout(15000);
  let geocodes=0;
  await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='tile.openstreetmap.org')return r.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/T54AAAAASUVORK5CYII=','base64'),headers:{'Access-Control-Allow-Origin':'*'}});if(u.hostname==='photon.komoot.io')geocodes++;if(u.origin!==origin.origin)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({status:503,json:{error:'fixture'}});return r.continue();});
  await page.addInitScript(()=>{localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'map-pick-stay',destination:'Tokyo, Japan',currency:'JPY',budget:0,startDate:'2030-02-01',days:[{items:[]},{items:[]}]}]));});
  await page.goto(base+'/trip/pip/map-pick-stay');await openMenu(page,'Add stop');await page.getByRole('button',{name:/^(?:Add )?stay & transport$/i}).click();
  const dialog=page.getByRole('dialog',{name:'Stay & transport'});await dialog.getByRole('button',{name:'Add accommodation',exact:true}).click();
  const form=dialog.getByRole('form',{name:'Add accommodation'});await form.getByLabel('Hotel name').fill('Map-picked stay');await form.getByRole('button',{name:'Choose on map'}).click();
  const map=form.getByRole('region',{name:'Choose accommodation map location'});await map.getByRole('button',{name:'Confirm map position'}).waitFor();
  const confirm=map.getByRole('button',{name:'Confirm map position'});await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='Confirm map position'&&!b.disabled));
  await confirm.click();const initial=[Number(await form.getByLabel('Latitude').inputValue()),Number(await form.getByLabel('Longitude').inputValue())];await form.getByRole('button',{name:'Remove confirmed location'}).click();await form.getByRole('button',{name:'Choose on map'}).click();await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='Confirm map position'&&!b.disabled));
  const canvas=map.locator('.leaflet-container'),bounds=await canvas.boundingBox();assert.ok(bounds);await canvas.click({position:{x:bounds.width*0.7,y:bounds.height*0.65}});await confirm.click();
  assert.equal(await form.getByLabel('Latitude').isVisible(),false);await form.getByRole('button',{name:'Save accommodation'}).click();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('wander.trip.stays.v1.guest:map-pick-stay')).stays[0]);assert.equal(saved.point.confirmation,'user-confirmed');assert.ok(Number.isFinite(saved.point.latitude)&&Number.isFinite(saved.point.longitude));assert.ok(Math.abs(saved.point.latitude-initial[0])>0.00001||Math.abs(saved.point.longitude-initial[1])>0.00001,'map position can move from the initial city centre');assert.equal(geocodes,0);
 }finally{await browser.close();}
});

test('a hotel in another country uses an independently selected city and local currency, and location changes invalidate its confirmed pin',async()=>{
 const browser=await chromium.launch();
 try{
  const p=await browser.newPage({viewport:{width:390,height:844}});p.setDefaultTimeout(15000);
  const queries=[];
  await p.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.hostname==='photon.komoot.io'){
    queries.push([u.searchParams.get('q'),Number(u.searchParams.get('lat'))]);
    return r.fulfill({json:{features:[
      {geometry:{type:'Point',coordinates:[2.35,48.85]},properties:{osm_type:'N',osm_id:51,osm_key:'tourism',osm_value:'hotel',name:'Cross-border hotel',countrycode:'FR',city:'Paris',country:'France'}},
      {geometry:{type:'Point',coordinates:[135.7681,35.0116]},properties:{osm_type:'N',osm_id:52,osm_key:'tourism',osm_value:'hotel',name:'Cross-border hotel',countrycode:'JP',city:'Kyoto',country:'Japan'}}
    ]},headers:{'Access-Control-Allow-Origin':'*'}});
   }
   if(u.origin!==origin.origin)return r.abort();
   if(u.pathname.startsWith('/api/'))return r.fulfill({status:503,json:{error:'fixture offline'}});
   return r.continue();
  });
  await p.addInitScript(()=>{
   if(localStorage.getItem('stay-cross-border-fixture'))return;
   localStorage.setItem('stay-cross-border-fixture','1');
   localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'cross-border',name:'Paris then Kyoto',destination:'Paris, France',startDate:'2030-01-01',budget:500,currency:'EUR',days:[{items:[]},{items:[]},{items:[]}]}]));
  });
  await p.goto(base+'/trip/pip/cross-border?date=2030-01-02');
  await openMenu(p,'Add stop');await p.getByRole('button',{name:/^(?:Add )?stay & transport$/i}).click();
  const dialog=p.getByRole('dialog',{name:'Stay & transport'});
  await dialog.getByRole('button',{name:'Add accommodation',exact:true}).click();
  let form=dialog.getByRole('form',{name:'Add accommodation'});
  await form.getByLabel('Hotel name').fill('Cross-border hotel');
  const city=form.getByRole('combobox',{name:'Accommodation search city'});
  await city.fill('Kyoto');await form.getByRole('option',{name:'Kyoto, Japan',exact:true}).click();
  await form.getByText('Times, map, estimate and notes',{exact:true}).click();
  assert.equal(await form.getByLabel('Currency').inputValue(),'JPY');
  await form.getByLabel('Estimated amount').fill('8500');
  await form.getByRole('button',{name:'Find hotel'}).click();
  const options=form.getByLabel('Location search results');await options.getByRole('button').waitFor();
  assert.equal(await options.getByRole('button').count(),1);
  await options.getByRole('button',{name:/Kyoto, Japan/}).click();
  await form.getByRole('button',{name:'Save accommodation'}).click();
  const key='wander.trip.stays.v1.guest:cross-border';
  const saved=()=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)).stays[0],key);
  const first=await saved();assert.equal(first.estimate.currency,'JPY');assert.equal(first.estimate.amountMinor,8500);assert.equal(first.point.latitude,35.0116);assert.equal(first.point.longitude,135.7681);assert.equal(first.searchScope.country,'JP');assert.match(first.searchScope.name,/Kyoto/);
  assert.deepEqual(queries,[['Cross-border hotel Kyoto',35.0116]]);
  await dialog.getByText('Cross-border hotel · 2030-01-02 to 2030-01-03',{exact:true}).click();
  await dialog.getByRole('button',{name:'Edit stay'}).click();
  form=dialog.getByRole('form',{name:'Edit accommodation'});
  await form.getByText('Times, map, estimate and notes',{exact:true}).click();
  assert.equal(await form.getByLabel('Currency').inputValue(),'JPY');
  assert.match(await form.getByRole('combobox',{name:'Accommodation search city'}).inputValue(),/Kyoto/);
  await form.getByLabel('Address (optional)').fill('New address, Kyoto, Japan');
  assert.equal(await form.getByRole('button',{name:'Remove confirmed location'}).count(),0);
  await form.getByLabel('Checkout date').fill('2030-01-05');
  await form.getByRole('button',{name:'Save accommodation'}).click();
  const edited=await saved();assert.equal(edited.point,null);assert.equal(edited.estimate.currency,'JPY');assert.equal(edited.estimate.amountMinor,8500);assert.deepEqual(edited.searchScope,first.searchScope);
  await dialog.getByText('Cross-border hotel · 2030-01-02 to 2030-01-05',{exact:true}).click();
  await dialog.getByText('Outside current trip dates. Check the booking before changing it.').waitFor();
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }finally{await browser.close();}
});
