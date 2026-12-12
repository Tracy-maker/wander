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
   await page.getByRole('heading',{name:'No stops pinned yet'}).waitFor();
   for(const [title,place] of [['Go for a walk','park'],['Find lunch','cafe']]){
    await page.getByLabel('Options for '+title,{exact:true}).click();
    await page.getByRole('button',{name:'Edit stop',exact:true}).click();
    await page.getByRole('combobox',{name:'Map location'}).selectOption(place);
    await page.getByRole('button',{name:'Save stop',exact:true}).click();
   }
   const pins=page.locator('.ww-itinerary-pin');
   await pins.nth(1).waitFor();
   assert.equal(await pins.count(),2);
   await pins.nth(0).click();
   await page.getByRole('status').filter({hasText:'Stop 1: Royal Park'}).waitFor();
   const map=await page.locator('.ww-itinerary-map').boundingBox(), list=await page.getByRole('list',{name:'Stops for this day'}).boundingBox();
   assert.ok(map.x>list.x+list.width);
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
  await page.getByRole('button',{name:'Map',exact:true}).click();
  const pin=page.locator('.ww-itinerary-pin').first();
  await pin.waitFor();
  assert.equal(await page.getByRole('list',{name:'Stops for this day'}).isVisible(),false);
  assert.equal(await page.locator('.ww-itinerary-map').isVisible(),true);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByRole('button',{name:'List',exact:true}).click();
  await page.getByRole('list',{name:'Stops for this day'}).waitFor();
  await page.getByRole('button',{name:'Next day',exact:true}).click();
  await page.getByRole('button',{name:'Map',exact:true}).click();
  await page.locator('.leaflet-tile-loaded').first().waitFor();
  await page.getByText(/Showing the Melbourne city map/).waitFor();
  assert.equal(await page.locator('.ww-itinerary-pin').count(),0);
 }finally{await browser.close();}
});
