const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');
const tile=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+AULsAAAAASUVORK5CYII=','base64');
const listKey='wander.pip.itineraries.v1',savedKey='wanderwhiz.trip.v1',cityKey='wander.trip.map-city.v1.jkt-trip';
const stored={id:'jkt-trip',name:'Jakarta holiday',destination:'Jakarta, Indonesia',source:'manual',startDate:'2027-04-26',createdAt:'2026-12-15T02:00:00Z',budget:0,currency:'IDR',days:[{items:[]}]};
const jakarta={name:'Jakarta',admin1:'Jakarta',country:'Indonesia',country_code:'ID',timeZone:'Asia/Jakarta',timezone:'Asia/Jakarta',latitude:-6.1754,longitude:106.8272};
const bandung={...jakarta,name:'Bandung',latitude:-6.9175,longitude:107.6191};
const melbourne={...jakarta,name:'Melbourne',country:'Australia',country_code:'AU',timezone:'Australia/Melbourne',latitude:-37.8136,longitude:144.9631};
const feature=(name,id,lng,lat,countrycode)=>({geometry:{type:'Point',coordinates:[lng,lat]},properties:{name,osm_id:id,osm_type:'N',countrycode}});
for(const width of [390,1280])test('Jakarta opens its own zero-pin map and rejects Melbourne at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width,height:850},geolocation:{latitude:-37.8136,longitude:144.9631},permissions:['geolocation']});
 await p.addInitScript(({listKey,savedKey,cityKey,stored})=>{
  if(localStorage.getItem(listKey))return;
  localStorage.setItem(listKey,JSON.stringify([stored]));
  sessionStorage.setItem(cityKey,JSON.stringify({destination:stored.destination,city:{name:'Bandung',country:'ID',lat:-6.9175,lng:107.6191,zone:'Asia/Jakarta'}}));
  localStorage.setItem(savedKey,JSON.stringify({currency:'AUD',currencyManual:true,saved:[
   {id:'vic',name:'Melbourne Market',kind:'food',latitude:-37.81,longitude:144.96},
   {id:'indo',name:'Jakarta Cafe',kind:'food',latitude:-6.18,longitude:106.84},
  ],expenses:[]}));
 },{listKey,savedKey,cityKey,stored});
 let geocodes=0,placeQueries=0;
 await p.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='tile.openstreetmap.org')return route.fulfill({body:tile,contentType:'image/png'});
  if(url.hostname==='geocoding-api.open-meteo.com'){
   geocodes++;
   assert.equal(url.searchParams.get('name'),'Jakarta');
   return route.fulfill({json:{results:[melbourne,bandung,jakarta]}});
  }
  if(url.hostname==='photon.komoot.io'){
   placeQueries++;
   assert.match(url.searchParams.get('q'),/Jakarta$/);
   assert.equal(url.searchParams.get('lat'),String(jakarta.latitude));
   return route.fulfill({json:{features:[
    feature('Melbourne Search Match',11,144.96,-37.81,'AU'),
    feature('Cross-country bad metadata',12,106.83,-6.19,'AU'),
    feature('Jakarta Search Match',13,106.83,-6.19,'ID'),
   ]}});
  }
  if(url.origin!==base)return route.abort();
  return route.continue();
 });
 await p.goto(base+'/trip/pip/jkt-trip');
 await p.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
 const map=p.getByRole('region',{name:"Map of this day's confirmed stops"});
 await map.getByText(/Showing the Jakarta.* city map/).waitFor();
 assert.equal(await map.locator('.leaflet-container').isVisible(),true);
 assert.equal(await map.locator('.ww-itinerary-pin').count(),0);
 assert.equal(await p.getByText('Confirm saved destination',{exact:true}).count(),0);
 assert.equal(geocodes,1);
 assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).city.lat,cityKey),jakarta.latitude);
 await p.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Day',exact:true}).click();
 await p.getByRole('button',{name:'Add stop',exact:true}).click();
 const form=p.getByRole('form',{name:'Add a stop',exact:true});
 await form.getByText(/Search places near Jakarta/).click();
 assert.equal(await form.getByLabel('Map location',{exact:true}).getByText('Melbourne Market',{exact:false}).count(),0);
 assert.equal(await form.getByLabel('Map location',{exact:true}).getByText('Jakarta Cafe',{exact:false}).count(),1);
 await form.getByLabel('Place name',{exact:true}).fill('Melbourne');
 await form.getByRole('button',{name:'Search',exact:true}).click();
 await form.getByRole('button',{name:'Use Jakarta Search Match',exact:true}).waitFor();
 assert.equal(await form.getByRole('button',{name:/Use (Melbourne|Cross-country)/}).count(),0);
 assert.equal(placeQueries,1);
 await form.getByLabel('Stop name',{exact:true}).fill('Call family');
 await form.getByRole('button',{name:'Save stop',exact:true}).click();
 await p.getByRole('heading',{name:'Call family',exact:true}).waitFor();
 await p.reload();
 await p.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
 await map.getByText(/Showing the Jakarta.* city map/).waitFor();
 assert.equal(geocodes,1,'verified saved anchor survives reload');
 const stop=await p.evaluate(k=>JSON.parse(localStorage.getItem(k))[0].days[0].items[0],listKey);
 assert.equal(stop.title,'Call family');
 assert.equal(stop.place,undefined);
});
