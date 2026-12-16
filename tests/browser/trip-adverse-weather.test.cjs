const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname));
const storage='wander.pip.itineraries.v1';
const trip=(source='manual')=>({id:'weather-plan',name:'Dalian plan',destination:'Dalian, China',source,currency:'CNY',budget:0,startDate:'2026-12-14',days:[
 {items:[{id:'park',title:'Park to keep',time:'15:00',category:'Outdoor',estimate:null}]},
 {items:[{id:'pier',title:'Pier visit',time:'14:00',category:'Outdoor',estimate:null}]},{items:[]}
]});
async function setup(t,source,weatherCode=[61,95,2]){
 const browser=await chromium.launch();
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:860}});
 page.setDefaultTimeout(8000);
 await page.clock.setFixedTime(new Date('2026-12-14T11:05:00Z'));
 const initial=trip(source);
 await page.addInitScript(({storage,initial})=>{if(!localStorage.getItem(storage))localStorage.setItem(storage,JSON.stringify([initial]));},{storage,initial});
 await page.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.hostname==='api.open-meteo.com'&&url.pathname==='/v1/forecast')return r.fulfill({json:{
   timezone:'Asia/Shanghai',current:{time:'2026-12-14T19:00',temperature_2m:12},
   daily:{time:['2026-12-14','2026-12-15','2026-12-16'],weather_code:weatherCode}
  }});
  if(url.origin!==new URL(base).origin)return r.abort();
  if(url.pathname!=='/api/discover')return r.continue();
  const food=url.searchParams.get('type')==='restaurants';
  const listing=(name,kind)=>({id:name,name,kind,latitude:38.915,longitude:121.615,hours:'24/7',source:'Synthetic test listing'});
  return r.fulfill({json:{places:food?[listing('Indoor Café','cafe'),listing('Covered Diner','restaurant'),listing('Neighbourhood Restaurant','restaurant')]:[listing('Local Museum','museum')]}});
 });
 await page.goto(base+'/trip/pip/weather-plan');
 return {page,initial,stored:()=>page.evaluate(storage=>JSON.parse(localStorage.getItem(storage))[0],storage)};
}

test('manual itinerary warns for today and tomorrow; cancelling leave-open never changes stops',async t=>{
 const {page,initial,stored}=await setup(t,'manual');
 const notice=page.getByRole('dialog',{name:'Weather may affect this day'});
 const weatherButton=page.getByRole('button',{name:'Weather for this day'});
 await weatherButton.locator('.ww-trip-weather-dot').waitFor();
 assert.equal(await notice.count(),0);
 await weatherButton.click();
 await notice.getByText('Rain or showers forecast').waitFor();
 await notice.getByRole('button',{name:'Keep current plan'}).click();
 await notice.waitFor({state:'hidden'});
 assert.deepEqual(await stored(),initial);
 await page.getByRole('button',{name:'Weather for this day'}).click();
 await notice.getByRole('button',{name:'Leave day open',exact:true}).click();
 await notice.getByRole('button',{name:'Cancel',exact:true}).click();
 assert.deepEqual(await stored(),initial);
 await page.keyboard.press('Escape');
 await notice.waitFor({state:'hidden'});
 await page.reload();
 const tomorrow=page.getByRole('complementary',{name:'Tomorrow’s weather forecast'});
 await tomorrow.getByText('Tomorrow · Thunderstorms forecast').waitFor();
 await tomorrow.getByRole('button',{name:'View tomorrow’s plan'}).click();
 await notice.getByText('Thunderstorms forecast').waitFor();
 await notice.getByRole('button',{name:'Leave day open',exact:true}).click();
 await notice.getByRole('button',{name:'Confirm leave day open'}).click();
 await page.getByText('This day is open. The trip dates are unchanged.').waitFor();
 const updated=await stored();
 assert.equal(updated.startDate,initial.startDate);
 assert.deepEqual(updated.days.map(d=>d.items.map(item=>item.id)),[['park'],[],[]]);
});

test('Pip preview offers only three meals in rain and no new stops on a storm day',async t=>{
 const {page,initial,stored}=await setup(t,'pip');
 await page.getByRole('button',{name:'Weather for this day'}).locator('.ww-trip-weather-dot').waitFor();
 assert.equal(await page.getByRole('dialog',{name:'Weather may affect this day'}).count(),0);
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Find places',exact:true}).click();
 await page.getByRole('button',{name:'Draft with Pip',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Plan the open time'});
 await dialog.getByRole('button',{name:'Make a draft'}).click();
 const rain=dialog.getByRole('region',{name:'Draft for Day 1'});
 await rain.getByText('Rain or showers forecast').waitFor();
 assert.equal(await rain.getByRole('checkbox').count(),3);
 for(const meal of ['Breakfast','Lunch','Dinner'])await rain.getByText(new RegExp(meal)).waitFor();
 assert.equal(await rain.getByText('Local Museum').count(),0);
 const storm=dialog.getByRole('region',{name:'Draft for Day 2'});
 await storm.getByText('Thunderstorms forecast').waitFor();
 assert.equal(await storm.getByRole('checkbox').count(),0);
 await dialog.getByRole('region',{name:'Draft for Day 3'}).getByText('Local Museum',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'Close Pip draft'}).click();
 assert.deepEqual(await stored(),initial);
});

test('reschedule moves stops only after choosing a different day and confirming',async t=>{
 const {page,initial,stored}=await setup(t,'manual');
 const notice=page.getByRole('dialog',{name:'Weather may affect this day'});
 const weatherButton=page.getByRole('button',{name:'Weather for this day'});
 await weatherButton.locator('.ww-trip-weather-dot').waitFor();
 await weatherButton.click();
 await notice.getByRole('button',{name:'Reschedule stops'}).click();
 const move=page.getByRole('form',{name:'Move all stops'});
 await move.getByLabel('Move to').selectOption({label:'Day 3 · 2026-12-16'});
 assert.deepEqual(await stored(),initial);
 await move.getByRole('button',{name:'Confirm move'}).click();
 await page.getByText('Stop moved to Day 3.').waitFor();
 const updated=await stored();
 assert.equal(updated.startDate,initial.startDate);
 assert.deepEqual(updated.days.map(d=>d.items.map(item=>item.id)),[[],['pier'],['park']]);
});

test('an already prepared Pip chat draft shows weather without dropping its stops',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:860}});
 page.setDefaultTimeout(8000);
 await page.clock.setFixedTime(new Date('2026-12-14T11:05:00Z'));
 const initial={id:'review-weather',kind:'chat',updated:Date.now(),plan:trip('pip')};
 await page.addInitScript(initial=>localStorage.setItem('wander.pip.review-draft.v1.'+initial.id,JSON.stringify(initial)),initial);
 await page.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.hostname==='api.open-meteo.com')return r.fulfill({json:{
   timezone:'Asia/Shanghai',current:{time:'2026-12-14T19:00',temperature_2m:12},
   daily:{time:['2026-12-14','2026-12-15','2026-12-16'],weather_code:[61,95,2]}
  }});
  return url.origin===new URL(base).origin?r.continue():r.abort();
 });
 await page.goto(base+'/trip/draft/'+initial.id);
 const warnings=page.getByRole('region',{name:'Forecast for this draft'});
 await warnings.getByText('Thunderstorms forecast').waitFor();
 await warnings.getByText(/Stops already in your draft have not changed/).waitFor();
 const review=page.getByRole('region',{name:'Draft itinerary'});
 await review.getByText('Day 2 · 1 stop',{exact:true}).click();
 await review.getByText('14:00 · Pier visit',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1')),null);
});

for(const width of [390,1280])test('Tokyo snow opens once without leaving the selected day at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:840},timezoneId:'Australia/Melbourne'});
 page.setDefaultTimeout(10000);
 await page.clock.setFixedTime(new Date('2026-12-16T00:00:00Z'));
 const initial={...trip(),id:'tokyo-snow',destination:'Tokyo, Japan',currency:'JPY',startDate:'2026-12-20'};
 await page.addInitScript(({storage,initial})=>{
  if(!localStorage.getItem(storage))localStorage.setItem(storage,JSON.stringify([initial]));
 },{storage,initial});
 await page.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.hostname==='api.open-meteo.com')return r.fulfill({json:{timezone:'Asia/Tokyo',
   current:{time:'2026-12-16T09:00',temperature_2m:12},daily:{time:['2026-12-20','2026-12-21','2026-12-22'],
    weather_code:[2,71,2],temperature_2m_max:[12,7,13],temperature_2m_min:[5,0,5]}}});
  return url.origin===new URL(base).origin?r.continue():r.abort();
 });
 await page.goto(base+'/trip/pip/tokyo-snow?date=2026-12-21');
 const warning=page.getByRole('dialog',{name:'Weather may affect this day'});
 await warning.getByText('Snow forecast',{exact:true}).waitFor();
 await warning.getByText('Tokyo, Japan · 2026-12-21 (local)',{exact:true}).waitFor();
 await warning.getByText('7°C',{exact:true}).waitFor();
 assert.ok(await warning.evaluate(e=>e.getBoundingClientRect().width<=innerWidth));
 await warning.getByRole('button',{name:'Close weather forecast'}).click();
 assert.match(page.url(),/\/trip\/pip\/tokyo-snow\?date=2026-12-21$/);
 assert.deepEqual(await page.evaluate(storage=>JSON.parse(localStorage.getItem(storage))[0],storage),initial);
 await page.reload();
 await page.getByRole('button',{name:'Weather for this day'}).locator('.ww-trip-weather-dot').waitFor();
 await warning.waitFor({state:'hidden'});
 await page.getByRole('button',{name:'Weather for this day'}).click();
 await warning.waitFor();
 await page.keyboard.press('Escape');
 await warning.waitFor({state:'hidden'});
});
