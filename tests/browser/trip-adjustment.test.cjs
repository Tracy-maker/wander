const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');
for(const mobile of [false,true]) test('Osaka rain can prompt a reviewed replacement without changing other days or visits on '+(mobile?'mobile':'desktop'),async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1280,height:900},timezoneId:'Australia/Melbourne'});
 await page.clock.setFixedTime(new Date('2026-12-17T00:00:00Z'));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='api.open-meteo.com')return route.fulfill({json:{timezone:'Asia/Tokyo',
   current:{time:'2026-12-17T09:00',temperature_2m:9,apparent_temperature:7,weather_code:61,is_day:1},
   daily:{time:['2026-12-17','2026-12-18'],temperature_2m_max:[12,12],temperature_2m_min:[4,4],precipitation_probability_max:[80,80],weather_code:[61,61],uv_index_max:[0,0]}}});
  if(url.origin!==new URL(base).origin)return route.abort();
  return route.continue();
 });
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:(_ok,fail)=>fail({code:1,message:'Permission denied'})}});
  if(localStorage.getItem('wander.pip.itineraries.v1'))return;
  const stop=(id,title,time)=>({id,title,time,category:'Sightseeing',estimate:null});
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'rain-osaka',destination:'Osaka',currency:'JPY',source:'manual',budget:0,name:'Osaka rainy day',startDate:'2026-12-17',
   days:[{id:'osaka-today',day:1,items:[stop('esplanade','Riverside walk','14:00'),stop('coffee','Coffee','16:00')]},{id:'osaka-next',day:2,items:[stop('market','Market','10:00')]}]}]));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({saved:[
   {id:'osaka-museum',name:'Osaka Science Museum',kind:'attraction',address:'Osaka',latitude:34.6925,longitude:135.492,url:'https://www.sci-museum.jp/',admission:'unknown'},
   {id:'wrong-city',name:'Paris Museum',kind:'attraction',address:'Paris',latitude:48.86,longitude:2.33,admission:'unknown'},
  ],days:{},currency:'JPY',budget:0,budgets:{},expenses:[]}));
 });
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0].days);
 await page.goto(base+'/trip/pip/rain-osaka');
 const {tripDiscoveryLink}=await import('../../src/utils/discoveryTrip.ts');
 const {exactDestinationCity}=await import('../../src/utils/itineraryDestination.ts');
 const today=new URL(tripDiscoveryLink('/weather',exactDestinationCity('Osaka'),'2026-12-17','rain-osaka'),base);
 const tomorrow=new URL(today);
 tomorrow.searchParams.set('date','2026-12-18');
 const weatherPanel=page.getByRole('region',{name:/^Osaka · /});
 const reviewLink=page.getByRole('link',{name:'Review alternatives for this trip day'});
 await page.goto(today.href);
 await weatherPanel.getByText('80%',{exact:true}).waitFor();
 assert.equal(await reviewLink.count(),0,'planning trip should not promise an unavailable replacement');
 await page.getByText('Today’s weather and other forecast days',{exact:true}).click();
 await page.getByRole('button',{name:/Use my location/i}).first().click();
 await page.getByText('Location unavailable. Search for a city instead.',{exact:true}).waitFor();
 assert.equal(await weatherPanel.getByRole('link',{name:'Back to this trip day',exact:true}).count(),1);
 await weatherPanel.getByText('80%',{exact:true}).waitFor();
 await weatherPanel.getByRole('link',{name:'Back to this trip day',exact:true}).click();
 await page.getByRole('button',{name:'Next day',exact:true}).click();
 await page.waitForURL(/date=2026-12-18/);
 await page.reload();
 await page.getByRole('heading',{name:'Day 2 · 2026-12-18',exact:true}).waitFor();
 const dayLinks=page.getByRole('region',{name:'Itinerary',exact:true});
 await require('./my-plan-navigation.cjs').openMenu(page,'More options');
 assert.match(await dayLinks.getByRole('link',{name:'Agenda for this day',exact:true}).getAttribute('href'),/date=2026-12-18/);
 const weather=dayLinks.getByRole('button',{name:'Weather for this day',exact:true});
 await weather.locator('.ww-trip-weather-dot').waitFor();
 await weather.click();
 const modal=page.getByRole('dialog',{name:'Weather may affect this day'});
 await modal.getByText(/2026-12-18/).waitFor();
 await modal.getByRole('button',{name:'Close weather forecast'}).click();
 await page.getByRole('combobox',{name:'Itinerary day',exact:true}).selectOption('osaka-today');
 await page.waitForURL(/date=2026-12-17/);
 await page.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'My Memories',exact:true}).click();
 await page.getByRole('button',{name:'Start trip'}).click();
 await page.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'My Plan',exact:true}).click();
 const original=await read();
 await page.goto(tomorrow.href);
 await weatherPanel.getByText('80%',{exact:true}).waitFor();
 assert.equal(await reviewLink.count(),0,'tomorrow weather should leave a way back but not promise a replacement today');
 assert.equal(await weatherPanel.getByRole('link',{name:'Back to this trip day',exact:true}).count(),1);
 await page.goto(today.href);
 await reviewLink.click();
 const review=page.locator('details').filter({has:page.getByText('Review an alternative for today',{exact:true})});
 await review.getByRole('combobox',{name:'Upcoming stop'}).selectOption('esplanade');
 assert.equal(await review.getByRole('option',{name:/Paris Museum/}).count(),0);
 await review.getByRole('combobox',{name:'Alternative from Favorites'}).selectOption('osaka-museum');
 await review.getByRole('button',{name:'Review change'}).click();
 await review.getByText('Before: 14:00 · Riverside walk',{exact:true}).waitFor();
 await review.getByText('After: 14:00 · Osaka Science Museum',{exact:true}).waitFor();
 assert.deepEqual(await read(),original);
 await review.getByRole('button',{name:'Keep original stop'}).click();
 assert.deepEqual(await read(),original);
 await review.getByRole('button',{name:'Review change'}).click();
 await review.getByRole('button',{name:'Confirm replacement'}).click();
 await page.getByText('Stop replaced.',{exact:true}).waitFor();
 const changed=await read();
 assert.equal(changed[0].items[0].title,'Osaka Science Museum');
 assert.equal(changed[0].items[0].time,'14:00');
 assert.notEqual(changed[0].items[0].id,original[0].items[0].id);
 assert.deepEqual(changed[0].items[1],original[0].items[1]);
 assert.deepEqual(changed[1],original[1]);
 await page.reload();
 assert.deepEqual(await read(),changed);
});
