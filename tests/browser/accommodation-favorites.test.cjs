const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
const origin=new URL(base);
if(!['localhost','127.0.0.1'].includes(origin.hostname))throw Error('Local server required');

for(const width of [390,1280])test('a saved stay stays out of sightseeing and opens the lodging editor from Favorites at '+width,async()=>{
 const browser=await chromium.launch();
 try{
  const p=await browser.newPage({viewport:{width,height:920}});p.setDefaultTimeout(10000);
  const hotels=[
   {id:'new-hotel',name:'Tokyo new hotel',latitude:35.6763,longitude:139.6504,address:'New street, Tokyo, Japan',kind:'hotel',rating:null,source:'OpenStreetMap'},
   {id:'legacy-hotel',name:'Tokyo legacy hotel',latitude:35.6765,longitude:139.6505,address:'Old street, Tokyo, Japan',kind:'hotel',rating:null,source:'OpenStreetMap'}
  ];
  await p.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==origin.origin)return r.abort();
   if(u.pathname==='/api/discover')return r.fulfill({json:{places:u.searchParams.get('category')==='lodging'?hotels:[]}});
   if(u.pathname.startsWith('/api/'))return r.fulfill({status:503,json:{error:'fixture unavailable'}});
   return r.continue();
  });
  await p.addInitScript(legacy=>{
   if(localStorage.getItem('ww-lodging-favorite-fixture'))return;
   localStorage.setItem('ww-lodging-favorite-fixture','1');
   localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'JPY',saved:[
    {id:'attraction:'+legacy.id,kind:'attraction',name:legacy.name,address:legacy.address,latitude:legacy.latitude,longitude:legacy.longitude,city:{name:'Tokyo',country:'JP'}},
    {id:'sight-museum',kind:'attraction',name:'Tokyo museum',latitude:35.6762,longitude:139.6503,city:{name:'Tokyo',country:'JP'}}
   ]}));
   localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'hotel-favorite-trip',destination:'Tokyo, Japan',name:'Tokyo plans',currency:'JPY',budget:500,startDate:'2030-01-01',source:'manual',days:[{id:'day1',items:[]},{id:'day2',items:[]}]}]));
  },hotels[1]);
  await p.goto(base+'/attractions?destination=Tokyo%2C+Japan&lat=35.6762&lng=139.6503&category=lodging');
  await p.getByRole('heading',{name:hotels[0].name,exact:true}).waitFor();
  await p.getByRole('button',{name:'Save '+hotels[0].name,exact:true}).click();
  assert.equal(await p.getByRole('button',{name:'Unsave '+hotels[0].name,exact:true}).getAttribute('aria-pressed'),'true');
  assert.equal(await p.getByRole('button',{name:hotels[1].name+' already saved in Favorites',exact:true}).isDisabled(),true);
  const read=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')).saved.map(({id,kind})=>[id,kind]));
  assert.deepEqual(await read(),[['attraction:legacy-hotel','attraction'],['sight-museum','attraction'],['accommodation:new-hotel','attraction']]);
  await p.goto(base+'/trip#trip-favorites');
  await p.getByRole('link',{name:'Plan from Favorites in Tokyo, Japan'}).click();
  const starter=p.getByRole('form',{name:'Create a starter itinerary'});
  await starter.getByRole('combobox',{name:'Day for Tokyo museum'}).waitFor();
  assert.equal(await starter.getByRole('combobox',{name:'Day for '+hotels[0].name}).count(),0);
  await starter.getByRole('link',{name:'Cancel',exact:true}).click();
  await p.waitForURL('**/trip#trip-favorites');
  await p.getByLabel('Favorite type').selectOption('accommodation');
  const card=p.locator('.ww-favorite-card').filter({hasText:hotels[0].name});
  await card.getByText('Accommodation',{exact:true}).waitFor();
  assert.equal(await p.locator('.ww-favorite-card').count(),1);
  await card.getByText('Add to accommodation',{exact:false}).click();
  await card.getByRole('link',{name:'Review as stay in Tokyo plans'}).click();
  const dialog=p.getByRole('dialog',{name:'Stay & transport'});
  const form=dialog.getByRole('form',{name:'Add accommodation'});
  await form.waitFor();
  assert.equal(await form.getByLabel('Hotel name').inputValue(),hotels[0].name);
  assert.equal(await form.getByLabel('Address (optional)').inputValue(),hotels[0].address);
  await form.getByRole('button',{name:'Confirm supplied location'}).click();
  await form.getByRole('button',{name:'Save accommodation'}).click();
  await dialog.getByRole('status').filter({hasText:'Accommodation saved.'}).waitFor();
  assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0].days.map(day=>day.items)),[[],[]]);
  assert.equal((await read()).length,3);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }finally{await browser.close();}
});
