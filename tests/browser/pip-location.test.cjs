const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests require a local server.');

test('Pip opens an explicit destination instead of asking for browser location',async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage();
  await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:()=>{window.geoCalls=(window.geoCalls||0)+1;}}}));
  const queries=[];
  await page.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.pathname==='/api/discover'){
    queries.push(u.searchParams.get('lat'));
    return route.fulfill({json:{places:[{id:'tokyo-park',name:'Tokyo test park',latitude:Number(u.searchParams.get('lat')),longitude:Number(u.searchParams.get('lng')),kind:'park',rating:null}]}});
   }
   if(u.pathname==='/api/travel-agent')return route.abort();
   return u.origin===new URL(base).origin?route.continue():route.abort();
  });
  await page.goto(base);
  await page.getByRole('button',{name:'Ask Pip',exact:true}).click();
  await page.getByRole('textbox',{name:'Ask Pip'}).fill('Explore Tokyo');
  await page.getByRole('button',{name:'Send',exact:true}).click();
  const open=page.getByRole('link',{name:/Open Explore/});
  await open.waitFor();
  await open.click();
  await page.waitForFunction(()=>document.querySelector('.ww-discovery-area-name')?.textContent.includes('Tokyo, Japan'));
  await page.getByRole('heading',{name:'Tokyo test park',exact:true}).waitFor();
  assert.deepEqual(queries,['35.6762']);
  assert.equal(await page.evaluate(()=>window.geoCalls||0),0);
 }finally{await browser.close();}
});

test('Pip keeps a self-reported city for nearby follow-ups and shares its city links on demand',async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage();
  page.setDefaultTimeout(8000);
  const posted=[],eventCities=[];
  await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:()=>{window.geoCalls=(window.geoCalls||0)+1;}}}));
  await page.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.pathname==='/api/travel-agent'){
    posted.push(route.request().postDataJSON().location);
    return route.fulfill({json:{answer:'Forecast received for the selected city.'}});
   }
   if(u.hostname==='api.open-meteo.com')return route.fulfill({status:503,body:'fixture'});
   if(u.pathname==='/api/city-guide'&&u.searchParams.get('mode')==='local')return route.fulfill({json:{city:{name:'Singapore',country:'SG',zone:'Asia/Singapore',lat:1.35,lng:103.82}}});
   if(u.pathname==='/api/events'){
    eventCities.push(u.searchParams.get('city'));
    return route.fulfill({json:{events:[],sources:[]}});
   }
   return u.origin===new URL(base).origin?route.continue():route.abort();
  });
  await page.goto(base);
  await page.getByRole('button',{name:'Ask Pip',exact:true}).click();
  const chat=page.getByRole('complementary',{name:'Pip travel assistant'});
  const ask=async message=>{await chat.getByRole('textbox',{name:'Ask Pip'}).fill(message);await chat.getByRole('button',{name:'Send',exact:true}).click();};
  await ask("I'm currently in Singapore");
  await chat.getByText(/I’ll use Singapore for this chat/).waitFor();
  await ask('What is the weather here?');
  await chat.getByText(/Forecast received for the selected city/).waitFor();
  assert.deepEqual(posted.map(city=>city.label),['Singapore']);
  await chat.getByRole('link',{name:/Check weather/}).click();
  await page.getByRole('heading',{name:'Singapore',exact:true}).waitFor();
  await chat.getByRole('link',{name:/Find events/}).click();
  await page.waitForURL(url=>url.pathname==='/events'&&url.searchParams.get('destination')==='Singapore');
  const calendar=page.getByRole('region',{name:'Travel city monthly events calendar'});
  await calendar.getByRole('heading',{name:/^Singapore, Singapore ·/}).waitFor();
  await calendar.getByText(/No verified listings for today/).waitFor();
  assert.deepEqual([...new Set(eventCities)],['Singapore']);
  assert.equal(await calendar.getByRole('complementary',{name:'NEARBY CITY attractions'}).count(),0);
  assert.equal(await page.evaluate(()=>window.geoCalls||0),0);
 }finally{await browser.close();}
});

test('Pip uses the open itinerary day without forwarding its title, notes or device location',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:850}});
 page.setDefaultTimeout(8000);
 const calls=[],agendaCalls=[];
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:ok=>{
   window.geoCalls=(window.geoCalls||0)+1;ok({coords:{latitude:-37.81,longitude:144.96}});
  }}});
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'open-osaka',
   name:'PRIVATE TRIP NAME',destination:'Osaka',startDate:'2026-12-19',budget:100,currency:'JPY',source:'manual',
   accommodation:'PRIVATE HOTEL',notes:'PRIVATE NOTES',days:[{id:'one',day:1,items:[{id:'stop',title:'PRIVATE STOP',time:'',category:'Sightseeing',estimate:null}]},{id:'two',day:2,items:[]}]}]));
 });
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin!==new URL(base).origin)return route.abort();
  if(u.pathname==='/api/travel-agent'){
   calls.push(route.request().postDataJSON());
   return route.fulfill({json:{answer:'Got the forecast for this check.'}});
  }
  if(u.pathname==='/api/events'){
   agendaCalls.push({method:route.request().method(),params:Object.fromEntries(u.searchParams)});
   return route.fulfill({json:{events:[{id:'osaka-fixture',title:'Public Osaka museum exhibition',start:'2026-12-19',source:'Museum calendar',url:'https://example.test/osaka-museum-exhibition'}],sources:['Museum calendar'],coverage:'single-source'}});
  }
  return route.continue();
 });
 await page.goto(base+'/trip/pip/open-osaka?date=2026-12-20');
 await page.getByRole('heading',{name:/Day 2 · 2026-12-20/}).waitFor();
 const show=async()=>page.getByRole('button',{name:'Ask Pip',exact:true}).click();
 const chat=page.getByRole('complementary',{name:'Pip travel assistant'});
 async function ask(text){
  await chat.getByRole('textbox',{name:'Ask Pip'}).fill(text);
  await chat.getByRole('button',{name:'Send',exact:true}).click();
  await chat.getByRole('button',{name:'Send',exact:true}).isDisabled();
 }
 await show();
 await ask('Weather for this day');
 await chat.getByText('Got the forecast for this check.',{exact:false}).first().waitFor();
 assert.equal(calls[0].location.label,'Osaka');
 assert.equal(calls[0].tripDate,'2026-12-20');
 assert.doesNotMatch(JSON.stringify(calls[0]),/PRIVATE|open-osaka|JPY/);
 assert.equal(await page.evaluate(()=>window.geoCalls||0),0);
 await chat.getByRole('button',{name:'Minimise Pip'}).click();
 await page.getByRole('button',{name:'Previous day',exact:true}).click();
 await page.getByRole('heading',{name:/Day 1 · 2026-12-19/}).waitFor();
 await show();
 await ask('What should I wear for this trip?');
 await chat.getByText('Got the forecast for this check.',{exact:false}).nth(1).waitFor();
 assert.equal(calls[1].tripDate,'2026-12-19');
 await ask('Weather in Tokyo tomorrow');
 await chat.getByText('Got the forecast for this check.',{exact:false}).nth(2).waitFor();
 assert.match(calls[2].location.label,/Tokyo/);
 assert.equal(calls[2].tripDate,undefined);
 await ask('Events for this day');
 await chat.getByText(/Public Osaka museum exhibition/).waitFor();
 const listing=chat.getByRole('link',{name:/Open Agenda/});
 const href=await listing.getAttribute('href');
 assert.ok(href);
 const listingUrl=new URL(href,base);
 assert.equal(listingUrl.pathname,'/events');
 assert.equal(listingUrl.searchParams.get('date'),'2026-12-19');
 assert.equal(listingUrl.searchParams.get('destination'),'Osaka, Japan');
 assert.deepEqual([...listingUrl.searchParams.keys()].sort(),['date','destination','lat','lng']);
 assert.deepEqual(agendaCalls,[{method:'GET',params:{
  city:'Osaka',country:'JP',zone:'Asia/Tokyo',lat:'34.6937',lng:'135.5023',from:'2026-12-19',to:'2026-12-19'
 }}]);
 assert.equal(calls.length,3,'Agenda results must not use the model');
 await ask('Plan my trip around my hotel PRIVATE HOTEL QUERY');
 const lodgingLink=chat.getByRole('link',{name:/Draft in this trip/});
 await lodgingLink.waitFor();
 const lodgingHref=new URL(await lodgingLink.getAttribute('href'),base);
 assert.equal(lodgingHref.pathname,'/trip/pip/open-osaka');
 assert.equal(lodgingHref.searchParams.get('page'),'places');
 assert.equal(lodgingHref.searchParams.get('date'),'2026-12-19');
 assert.equal(calls.length,3,'existing trip lodging planning stays local');
 await ask('How can I avoid jet lag on a long flight?');
 await chat.getByText('Got the forecast for this check.',{exact:false}).nth(3).waitFor();
 assert.equal(calls.length,4);
 assert.doesNotMatch(JSON.stringify(calls),/PRIVATE|open-osaka|JPY|Events for this day|Public Osaka museum exhibition/);
 assert.equal(await page.evaluate(()=>window.geoCalls||0),0);
});
