const {test}=require('node:test'), assert=require('node:assert/strict'),{chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Use an isolated local server.');
for(const width of [320,390,1280])test('Weather has no redundant Pack smart panel; global Pip remains accessible at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<600,isMobile:width<600});
 await page.clock.setFixedTime(new Date('2026-12-14T21:00:00Z'));
 let requests=0;
 await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(_ok,fail){fail({code:1});}}}));
 await page.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.pathname==='/api/travel-agent'){requests++;return r.abort();}
  if(url.hostname==='api.open-meteo.com')return r.fulfill({json:{timezone:'Australia/Melbourne',current:{time:'2026-12-15T08:00',temperature_2m:11,weather_code:61,apparent_temperature:8,is_day:1},daily:{time:['2026-12-15'],temperature_2m_max:[16],temperature_2m_min:[8],precipitation_probability_max:[70],weather_code:[61],uv_index_max:[4]}}});
  return url.origin===new URL(base).origin?r.continue():r.abort();
 });
 await page.goto(base+'/weather?destination=Melbourne&lat=-37.81&lng=144.96');
 await page.getByRole('heading',{name:'Dress and pack for your day'}).waitFor();
 assert.equal(await page.locator('.ww-advice-grid article').count(),4);
 assert.equal(await page.getByRole('region',{name:'Travel tips for your day'}).count(),0);
 assert.equal(await page.getByText('PACK SMART',{exact:true}).count(),0);
 const btn=page.getByRole('button',{name:'Ask Pip',exact:true});await btn.waitFor();
 if(width<600)await btn.tap();else {await btn.focus();await page.keyboard.press('Enter');}
 await page.getByRole('complementary',{name:'Pip travel assistant'}).waitFor();
 assert.equal(requests,0);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

for(const width of [390,1280])test('The packing CTA restores the selected forecast city and date to Pip without model or duplicate forecast requests at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<600,isMobile:width<600});
 await page.clock.setFixedTime(new Date('2026-12-23T01:00:00Z'));
 let modelRequests=0,forecasts=0;
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.pathname==='/api/travel-agent'){modelRequests++;return route.abort();}
  if(url.hostname==='api.open-meteo.com'){forecasts++;return route.fulfill({json:{timezone:'Asia/Tokyo',current:{time:'2026-12-23T10:00',temperature_2m:15,weather_code:0,is_day:1},daily:{time:['2026-12-23','2026-12-24'],temperature_2m_max:[20,10],temperature_2m_min:[10,5],precipitation_probability_max:[10,80],weather_code:[0,61],uv_index_max:[2,1]}}});}
  return url.origin===new URL(base).origin?route.continue():route.abort();
 });
 await page.goto(base+'/weather?destination=Tokyo&lat=35.6762&lng=139.6503');
 await page.getByRole('button',{name:/2026-12-24, Rain/}).click();
 await page.getByRole('button',{name:'Ask Pip about this forecast'}).click();
 const chat=page.getByRole('complementary',{name:'Pip travel assistant'});
 await chat.getByText('Destination: Tokyo',{exact:false}).waitFor();
 await chat.getByText('Forecast for 2026-12-24 (local date).',{exact:false}).waitFor();
 assert.ok(await chat.getByText(/Rain 80%/).isVisible());
 assert.equal(modelRequests,0);assert.equal(forecasts,1);
 assert.equal(await page.getByRole('region',{name:'Travel tips for your day'}).count(),0);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});
