const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');

test('trip map is a detail view shared by manual and Pip, with verified stops only',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1230,height:900}});
  const safeTile=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+AULsAAAAASUVORK5CYII=','base64');
  await page.route('https://tile.openstreetmap.org/**',route=>route.fulfill({status:200,contentType:'image/png',body:safeTile}));
  await page.addInitScript(()=>{
   if(localStorage.getItem('map-test-seeded'))return;
   localStorage.setItem('map-test-seeded','1');
   localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',currencyManual:true,saved:[
    {kind:'attraction',id:'park',name:'Royal Park',address:'Parkville',latitude:-37.7901,longitude:144.9500},
    {kind:'food',id:'cafe',name:'Riverside Cafe',address:'Southbank',latitude:-37.8221,longitude:144.9653}
   ]}));
   const days=[{items:[{title:'Go for a walk',time:'09:00',estimate:null},{title:'Find lunch',time:'12:00',estimate:null}]},{items:[{title:'Ask a local',time:'10:00',estimate:null}]}];
   const draft={destination:'Melbourne',currency:'AUD',budget:100,startDate:'2027-04-10',days};
   localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{...draft,id:'manual',source:'manual'},{...draft,id:'pip'}]));
  });
  await page.goto(base+'/trip');
  assert.equal(await page.locator('.ww-itinerary-map').count(),0);
  for(const id of ['manual','pip']){
   await page.goto(base+'/trip/pip/'+id);
   await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
   await page.getByRole('heading',{name:'No stops pinned yet'}).waitFor();
   await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Day',exact:true}).click();
   for(const [title,place] of [['Go for a walk','park'],['Find lunch','cafe']]){
    await page.getByLabel('Options for '+title,{exact:true}).click();
    await page.getByRole('button',{name:'Edit stop',exact:true}).click();
    await page.getByRole('combobox',{name:'Map location'}).selectOption(place);
    await page.getByRole('button',{name:'Save stop',exact:true}).click();
   }
   await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
   const pins=page.locator('.ww-itinerary-pin');
   await pins.nth(1).waitFor();
   assert.equal(await pins.count(),2);
   await pins.nth(0).click();
   await page.getByRole('status').filter({hasText:'Stop 1: Royal Park'}).waitFor();
   const map=await page.locator('.ww-itinerary-map').boundingBox();
   const dock=await page.getByRole('region',{name:'Travel estimate',exact:true}).boundingBox();
   const pane=await page.getByRole('region',{name:"Map of this day's confirmed stops",exact:true}).boundingBox();
   assert.ok(map&&dock&&pane&&map.width>=pane.width*.85
    &&Math.abs(dock.width-map.width)<=2&&Math.abs(dock.x-map.x)<=2&&dock.y+dock.height<=map.y+2,'full map is primary; aligned route controls do not obstruct the canvas');
   assert.equal(await page.getByRole('list',{name:'Stops for this day'}).isVisible(),false);
   await page.getByRole('button',{name:'Next day',exact:true}).click();
   await page.getByRole('heading',{name:'No stops pinned yet'}).waitFor();
   assert.equal(await pins.count(),0);
   const mapPane=page.getByRole('region',{name:"Map of this day's confirmed stops",exact:true});
   await mapPane.locator('.leaflet-tile-loaded').first().waitFor();
   await mapPane.getByText(/Showing the Melbourne city map/).waitFor();
   assert.equal(await mapPane.locator('.leaflet-overlay-pane path').count(),0);
  }
  await page.setViewportSize({width:390,height:844});
  await page.goto(base+'/trip/pip/manual');
  await page.getByRole('heading',{name:'Day 2 · 2027-04-11',exact:true}).waitFor();
  await page.getByRole('button',{name:'Previous day',exact:true}).click();
  await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
  const pin=page.locator('.ww-itinerary-pin').first();
  await pin.waitFor();
  assert.equal(await page.getByRole('list',{name:'Stops for this day'}).isVisible(),false);
  assert.equal(await page.locator('.ww-itinerary-map').isVisible(),true);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Day',exact:true}).click();
  await page.getByRole('list',{name:'Stops for this day'}).waitFor();
  await page.getByRole('button',{name:'Next day',exact:true}).click();
  await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
  await page.locator('.leaflet-tile-loaded').first().waitFor();
  await page.getByText(/Showing the Melbourne city map/).waitFor();
  assert.equal(await page.locator('.ww-itinerary-pin').count(),0);
 }finally{await browser.close();}
});

test('an old Tokyo stop pinned in Australia stays in the plan but never plots or exports the wrong point',async t=>{
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1230,height:900}});page.setDefaultTimeout(7000);
 const tile=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+AULsAAAAASUVORK5CYII=','base64');
 await page.route('https://tile.openstreetmap.org/**',route=>route.fulfill({status:200,contentType:'image/png',body:tile}));
 await page.route('https://photon.komoot.io/**',route=>{
  const query=new URL(route.request().url()).searchParams.get('q');
  assert.match(query,/Sensō-ji Temple Tokyo/);
  return route.fulfill({json:{features:[{geometry:{type:'Point',coordinates:[139.7967,35.7148]},properties:{name:'Sensō-ji Temple',osm_type:'W',osm_id:12345,countrycode:'JP'}}]}});
 });
 await page.addInitScript(()=>{
  if(localStorage.getItem('distant-pin-seed'))return;
  localStorage.setItem('distant-pin-seed','1');
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'JPY',currencyManual:true,saved:[
   {kind:'attraction',id:'tokyo-temple',name:'Sensō-ji Temple',latitude:35.7148,longitude:139.7967},
  ]}));
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'legacy-tokyo',source:'manual',destination:'Tokyo',currency:'JPY',budget:30000,startDate:'2027-04-10',days:[{items:[
   {title:'Sensō-ji Temple',time:'09:00',estimate:null,place:{id:'wrong-melbourne',name:'Melbourne',latitude:-37.8136,longitude:144.9631}},
   {title:'Museum',time:'14:00',estimate:null,place:{id:'museum',name:'Tokyo museum',latitude:35.7000,longitude:139.7000}},
  ]}]}]));
 });
 await page.goto(base+'/trip/pip/legacy-tokyo');
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
 const pins=page.locator('.ww-itinerary-pin');
 await pins.first().waitFor();
 assert.deepEqual(await pins.allTextContents(),['2']);
 assert.equal(await page.locator('.leaflet-overlay-pane path').count(),0);
 const original=await page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0].days[0].items[0].place);
 assert.equal(original.id,'wrong-melbourne');
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Settings',exact:true}).click();
 const saved=page.waitForEvent('download');
 await page.getByRole('button',{name:'Download trip plan',exact:true}).click();
 const file=await saved;
 const html=await require('node:fs/promises').readFile(await file.path(),'utf8');
 assert.match(html,/Sensō-ji Temple/);assert.doesNotMatch(html,/-37\.81360|144\.96310/);
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Day',exact:true}).click();
 await page.getByRole('button',{name:'Confirm map location for Sensō-ji Temple',exact:true}).click();
 const select=page.getByRole('combobox',{name:'Map location'});
 assert.equal(await select.inputValue(),'');
 assert.equal(await page.getByRole('button',{name:'Confirm location',exact:true}).isDisabled(),true);
 await page.getByRole('button',{name:'Use Sensō-ji Temple',exact:true}).waitFor();
 assert.equal(await select.locator('option[value=wrong-melbourne]').count(),0);
 await select.selectOption('tokyo-temple');
 await page.getByRole('button',{name:'Confirm location',exact:true}).click();
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
 await pins.nth(1).waitFor();
 assert.deepEqual((await pins.allTextContents()).sort(),['1','2']);
 const corrected=await page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0].days[0].items[0].place);
 assert.equal(corrected.id,'tokyo-temple');
});

test('nearby confirmed stops are individually visible and the fourth pin selects its own stop',async t=>{
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1230,height:900}});page.setDefaultTimeout(7000);
 const tile=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+AULsAAAAASUVORK5CYII=','base64');
 await page.route('https://tile.openstreetmap.org/**',route=>route.fulfill({status:200,contentType:'image/png',body:tile}));
 await page.addInitScript(()=>{
  const points=[[35.7148,139.7967],[35.7000,139.7000],[35.6800,139.7600],[35.6800,139.7600]];
  const items=points.map(([latitude,longitude],index)=>({title:'Tokyo stop '+(index+1),time:'',estimate:null,place:{id:'p'+index,name:'Tokyo place '+(index+1),latitude,longitude}}));
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'four-pins',destination:'Tokyo',currency:'JPY',budget:30000,startDate:'2027-04-10',days:[{items}]}]));
 });
 await page.goto(base+'/trip/pip/four-pins');
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
 const pins=page.locator('.ww-itinerary-pin');
 await pins.nth(3).waitFor();
 const third=pins.filter({hasText:/^3$/}),fourth=pins.filter({hasText:/^4$/});
 await page.waitForFunction(()=>{
  const markers=[...document.querySelectorAll('.ww-itinerary-pin')];
  const a=markers.find(n=>n.textContent==='3')?.getBoundingClientRect(),b=markers.find(n=>n.textContent==='4')?.getBoundingClientRect();
  return Boolean(a&&b&&(Math.abs(a.x-b.x)>=32||Math.abs(a.y-b.y)>=32));
 });
 await fourth.click();
 await page.getByRole('status').filter({hasText:'Stop 4: Tokyo place 4'}).waitFor();
 assert.equal(await third.count(),1);
 assert.equal(await page.getByRole('region',{name:"Map of this day's confirmed stops"}).getByText('4 pinned',{exact:true}).count(),1);
});

test('a traveler can find Ueno Park by activity name when Photon is unavailable',async t=>{
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});page.setDefaultTimeout(7000);
 await page.route('https://photon.komoot.io/**',route=>route.fulfill({status:503,json:{message:'Unavailable'}}));
 await page.route('**/api/city-guide?*',route=>{
  const params=new URL(route.request().url()).searchParams;
  if(params.get('mode')!=='attractions')return route.fulfill({json:{}});
  assert.equal(params.get('city'),'Tokyo');
  return route.fulfill({json:{places:[
   {id:'wrong',name:'Ueno Park',latitude:-37.81,longitude:144.96},
   {id:'name-only',name:'Ueno Park'},
   {id:'correct',name:'Ueno Park',latitude:35.7143,longitude:139.7740},
  ]}});
 });
 await page.addInitScript(()=>localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([
  {id:'ueno',destination:'Tokyo',currency:'JPY',budget:10000,startDate:'2027-04-10',days:[{items:[{title:'Ueno Park walk',time:'10:00',estimate:null}]}]}
 ])));
 await page.goto(base+'/trip/pip/ueno');
 await page.getByRole('button',{name:'Confirm map location for Ueno Park walk',exact:true}).click();
 const result=page.getByRole('button',{name:'Use Ueno Park',exact:true});
 await result.waitFor();assert.equal(await result.count(),1);
 await result.click();
 await page.getByRole('button',{name:'Confirm location',exact:true}).click();
 await page.getByRole('button',{name:/^Show on map: /}).waitFor();
 const stop=await page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0].days[0].items[0]);
 assert.equal(stop.title,'Ueno Park walk');
 assert.equal(stop.place.id,'correct');
});

test('Osaka empty favorites link has readable text and both failed lookups leave the stop intact',async t=>{
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());
 for(const width of [390,1280]){
  const p=await browser.newPage({viewport:{width,height:900}});p.setDefaultTimeout(7000);
  await p.addInitScript(()=>{
   if(sessionStorage.getItem('osaka-empty-test'))return;sessionStorage.setItem('osaka-empty-test','1');
   localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'osaka',destination:'Osaka',currency:'JPY',budget:0,startDate:'2028-03-16',days:[{items:[{title:'A riverside walk',time:'10:00',estimate:null}]}]}]));
  });
  await p.route('https://photon.komoot.io/**',r=>r.fulfill({status:503,json:{}}));
  await p.route('**/api/city-guide?*',r=>r.fulfill({status:503,json:{}}));
  await p.goto(base+'/trip/pip/osaka');
  await p.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Find places',exact:true}).click();
 const link=p.getByRole('region',{name:'Saved places for this city'}).getByRole('link',{name:'Explore Osaka',exact:true});
  await link.waitFor();
  const contrast=await link.evaluate(node=>{
   const style=getComputedStyle(node);
   const luminance=value=>(value.match(/[0-9.]+/g)||[]).slice(0,3).map(x=>Number(x)/255).map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4).reduce((sum,x,i)=>sum+x*[0.2126,0.7152,0.0722][i],0);
   const a=luminance(style.webkitTextFillColor||style.color),b=luminance(style.backgroundColor);
   return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
  });
  assert.ok(contrast>=4.5,'link must be readable at '+width+'px, actual ratio '+contrast);
  await p.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Day',exact:true}).click();
 await p.getByRole('button',{name:'Confirm map location for A riverside walk',exact:true}).click();
  await p.getByRole('status').filter({hasText:'Your stop is already saved'}).waitFor();
  await p.getByRole('link',{name:'Explore Osaka instead',exact:true}).waitFor();
  assert.equal(await p.getByRole('button',{name:'Confirm location',exact:true}).isDisabled(),true);
  await p.getByRole('button',{name:'Keep stop as-is',exact:true}).click();
  await p.getByRole('heading',{name:'A riverside walk',exact:true}).waitFor();
  await p.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Find places',exact:true}).click();
 await link.click();
  await p.waitForURL(/attractions.*destination=Osaka/);
  await p.close();
 }
});
