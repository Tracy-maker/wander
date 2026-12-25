const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');

for(const width of [390,1280])test('Trip-day Weather leads with its date and does not repeat that forecast at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:850},timezoneId:'Asia/Tokyo'});
 await page.clock.setFixedTime(new Date('2026-12-15T00:00:00Z'));
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin===new URL(base).origin)return route.continue();
  if(u.hostname==='api.open-meteo.com')return route.fulfill({json:{timezone:'Asia/Tokyo',
   current:{time:'2026-12-15T09:00',temperature_2m:6,apparent_temperature:3,relative_humidity_2m:67,weather_code:2,wind_speed_10m:5,is_day:1},
   daily:{time:['2026-12-15','2026-12-21'],temperature_2m_max:[8,7],temperature_2m_min:[2,0],precipitation_probability_max:[61,90],weather_code:[2,61]}}});
  return route.abort();
 });
 await page.goto(base+'/weather?destination=Tokyo%2C%20Japan&lat=35.68&lng=139.69&date=2026-12-21&trip=test-tokyo');
 const hero=page.getByRole('region',{name:/Tokyo.*21 December 2026/});
 await hero.getByText('Rain or showers',{exact:true}).waitFor({timeout:8000});
 await hero.getByText('90%',{exact:true}).waitFor();
 assert.equal(await hero.getByRole('link',{name:'Back to this trip day'}).getAttribute('href'),'/trip/pip/test-tokyo?date=2026-12-21');
 assert.equal(await page.getByText('Partly cloudy',{exact:true}).first().isVisible(),false);
 await page.getByText('Today’s weather and other forecast days',{exact:true}).click();
 await page.getByRole('heading',{name:'Other forecast days',exact:true}).waitFor();
 assert.equal(await page.locator('.ww-forecast-grid article').count(),1);
 assert.equal(await page.getByText('90%',{exact:true}).count(),1);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

test('Pip saves three rain-day meal times even with no venues and does not add map pins',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1280,height:850},timezoneId:'Asia/Tokyo'});
 await page.clock.setFixedTime(new Date('2026-12-15T00:00:00Z'));
 await page.addInitScript(()=>{
  const key='wander.pip.itineraries.v1';
  if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify([{id:'tokyo-rain',name:'Tokyo adventure',destination:'Tokyo, Japan',currency:'JPY',budget:0,startDate:'2026-12-21',days:[{items:[]}]}]));
 });
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.hostname==='api.open-meteo.com')return route.fulfill({json:{timezone:'Asia/Tokyo',
   current:{time:'2026-12-15T09:00',temperature_2m:6,apparent_temperature:3,relative_humidity_2m:67,weather_code:2,wind_speed_10m:5,is_day:1},
   daily:{time:['2026-12-15','2026-12-21'],temperature_2m_max:[8,7],temperature_2m_min:[2,0],precipitation_probability_max:[61,90],weather_code:[2,61]}}});
  if(u.origin!==new URL(base).origin)return route.abort();
  if(u.pathname==='/api/discover')return route.fulfill({status:503,json:{error:'Fixtures have no place listings'}});
  return route.continue();
 });
 await page.goto(base+'/trip/pip/tokyo-rain');
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Find places',exact:true}).click();
 await page.getByRole('button',{name:'Draft with Pip',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Plan the open time'});
 await dialog.getByRole('button',{name:'Make a draft',exact:true}).click();
 await dialog.getByText('Meal times without a venue can be saved.',{exact:false}).waitFor({timeout:10000});
 await dialog.getByRole('button',{name:'Add 3 selected',exact:true}).click();
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Day',exact:true}).click();
 await page.getByRole('region',{name:'Schedule'}).getByText('Breakfast · place to choose',{exact:true}).waitFor();
 await page.reload();
 for(const meal of ['Breakfast','Lunch','Dinner'])await page.getByRole('region',{name:'Schedule'}).getByText(meal+' · place to choose',{exact:true}).waitFor();
 const slots=await page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0].days[0].items);
 assert.deepEqual(slots.map(s=>s.time),['09:00','12:30','18:30']);
 assert.ok(slots.every(s=>!s.place&&s.category==='Food'));
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
 const map=page.getByRole('region',{name:"Map of this day's confirmed stops"});
 await map.getByText('0 pinned · 3 without a map pin',{exact:true}).waitFor();
 assert.equal(await map.locator('.ww-itinerary-pin').count(),0);
});
