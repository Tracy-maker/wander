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
   daily:{time:['2026-12-17'],temperature_2m_max:[12],temperature_2m_min:[4],precipitation_probability_max:[80],weather_code:[61],uv_index_max:[0]}}});
  if(url.origin!==new URL(base).origin)return route.abort();
  return route.continue();
 });
 await page.addInitScript(()=>{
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
 await page.getByRole('button',{name:'Start trip'}).click();
 const original=await read();
 const forecast=page.getByRole('link',{name:/weather|forecast/i}).filter({hasText:/weather|forecast/i});
 const linked=(await Promise.all((await forecast.all()).map(x=>x.getAttribute('href')))).find(h=>h?.includes('trip=rain-osaka'));
 assert.ok(linked);
 await page.goto(new URL(linked,base).href);
 await page.getByRole('link',{name:'Review alternatives for this trip day'}).click();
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
