const {fixtureWeatherClock}=require('./fixtures/weather-clock.cjs');
const {firebaseVisual}=require('./fixtures/firebase-visual.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
const origin=new URL(base).origin;
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required');

async function open(t,width){
 const browser=await chromium.launch();
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<500,isMobile:width<500,reducedMotion:'reduce'});
 const fixed=new Date('2026-12-15T00:00:00Z');
 await page.clock.setFixedTime(fixed);
 const reports={rates:0,forecast:0,selectedForecast:0};
 await page.addInitScript(()=>{
  window.locationAttempts=0;
  Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:(_,deny)=>{window.locationAttempts++;deny({code:1});}}});
 });
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='open.er-api.com'){
   reports.rates++;
   return route.fulfill({json:{result:'success',base_code:'USD',time_last_update_unix:Math.floor(fixed.getTime()/1000)-60,rates:{USD:1,EUR:.9,AUD:1.5}},headers:{'access-control-allow-origin':'*'}});
  }
  if(url.hostname==='api.open-meteo.com'){
   reports.forecast++;
   if(url.searchParams.get('latitude')==='35.68'&&url.searchParams.get('longitude')==='139.69')reports.selectedForecast++;
   return route.fulfill({json:fixtureWeatherClock({timezone:'Asia/Tokyo',current:{time:'2026-12-15T09:00',temperature_2m:6,weather_code:2,is_day:1},daily:{time:['2026-12-15','2026-12-21'],temperature_2m_max:[8,7],temperature_2m_min:[2,0],precipitation_probability_max:[11,20],weather_code:[2,0]}},url,fixed)});
  }
  if(url.origin!==origin)return route.abort();
  return route.continue();
 });
 page.setDefaultTimeout(7000);
 return {page,reports};
}

for(const width of [320,390,1440])test('Travel Essentials opens one tool, keeps visit state and does not repeat weather or FX lookups at '+width,async t=>{
 const {page,reports}=await open(t,width);
 await page.goto(base);
 await page.locator('main:not([data-ww-route-loading]) h1').first().waitFor();
 const menu=page.getByRole('button',{name:'Open navigation',exact:true});
 if(await menu.isVisible())await menu.click();
 const mainNav=page.getByRole('navigation',{name:'Main navigation'});
 assert.deepEqual(await mainNav.getByRole('link').allTextContents(),['Home','Explore','Agenda','Travel Essentials','My trip']);
 await mainNav.getByRole('link',{name:'Travel Essentials'}).click();
 await page.waitForURL('**/travel-essentials');
 const tools=page.getByRole('navigation',{name:'Travel Essentials tools'});
 assert.equal(await tools.getByRole('link',{name:'Weather',exact:true}).getAttribute('aria-current'),'page');
 assert.notEqual(await tools.getByRole('link',{name:'Weather',exact:true}).evaluate(el=>getComputedStyle(el).backgroundColor),await tools.getByRole('link',{name:'World Clock',exact:true}).evaluate(el=>getComputedStyle(el).backgroundColor),'Selected travel tool shares the visible My Trip tab state');

 assert.equal(await page.locator('main').count(),1);
 assert.equal(reports.rates,0);
 const search=page.getByLabel('City or coordinates',{exact:true});
 await search.fill('35.68, 139.69');
 await page.getByRole('button',{name:'Search',exact:true}).click();
 await page.getByText('6°',{exact:true}).first().waitFor();
 if(process.env.ESSENTIALS_SCREENSHOTS)await page.screenshot({path:process.env.ESSENTIALS_SCREENSHOTS+'/weather-'+width+'.png'});
 const afterForecast=reports.forecast;
 assert.equal(afterForecast,1);
 const currency=tools.getByRole('link',{name:'Currency',exact:true});
 await currency.focus();
 await page.keyboard.press('Enter');
 await page.waitForURL('**/travel-essentials/currency');
 await page.getByRole('heading',{name:'Currency'}).waitFor();
 await page.getByRole('button',{name:'USD to EUR'}).click();
 await page.getByLabel('Amount',{exact:true}).fill('275.25');
 await page.getByTestId('currency-total').waitFor();
 const quote=await page.getByTestId('currency-total').textContent();
 if(process.env.ESSENTIALS_SCREENSHOTS)await page.screenshot({path:process.env.ESSENTIALS_SCREENSHOTS+'/currency-'+width+'.png'});
 assert.equal(reports.rates,1);
 await tools.getByRole('link',{name:'World Clock',exact:true}).click();
 await page.waitForURL('**/travel-essentials/world-clock');
 const cityClocks=page.getByRole('region',{name:'My city clocks'});
 await cityClocks.getByRole('button',{name:'Tokyo',exact:true}).click();
 await page.locator('.ww-city-spotlight').getByRole('heading',{name:'Tokyo'}).waitFor();
 await cityClocks.locator('.ww-saved-weather').first().filter({hasText:'6°C'}).waitFor();
 const clockForecasts=reports.forecast;
 if(process.env.ESSENTIALS_SCREENSHOTS)await page.screenshot({path:process.env.ESSENTIALS_SCREENSHOTS+'/clock-'+width+'.png'});
 await tools.getByRole('link',{name:'Weather',exact:true}).click();
 await page.getByText('6°',{exact:true}).first().waitFor();
 assert.equal(await search.inputValue(),'35.68, 139.69');
 assert.equal(reports.selectedForecast,afterForecast);
 await tools.getByRole('link',{name:'Currency',exact:true}).click();
 assert.equal(await page.getByLabel('Amount',{exact:true}).inputValue(),'275.25');
 await page.getByTestId('currency-total').waitFor();
 assert.equal(await page.getByTestId('currency-total').textContent(),quote);
 assert.equal(reports.rates,1);
 await tools.getByRole('link',{name:'World Clock',exact:true}).click();
 await page.locator('.ww-city-spotlight').getByRole('heading',{name:'Tokyo'}).waitFor();
 await page.getByRole('region',{name:'My city clocks'}).locator('.ww-saved-weather').first().filter({hasText:'6°C'}).waitFor();
 assert.equal(reports.forecast,clockForecasts);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 const boxes=await tools.getByRole('link').evaluateAll(links=>links.map(link=>link.getBoundingClientRect().height));
 assert.ok(boxes.every(height=>height>=44),JSON.stringify(boxes));
});

test('legacy links retain the right tool, exact weather query and trip-date context after switching',async t=>{
 const {page,reports}=await open(t,390);
 const tools=page.getByRole('navigation',{name:'Travel Essentials tools'});
 for(const [path,tool] of [['/time','World Clock'],['/currency','Currency']]){
  await page.goto(base+path);
  assert.equal(await tools.getByRole('link',{name:tool,exact:true}).getAttribute('aria-current'),'page');
  assert.equal(new URL(page.url()).pathname,path);
 }
 const link='/weather?destination=Tokyo%2C%20Japan&lat=35.68&lng=139.69&date=2026-12-21&trip=test-tokyo';
 await page.goto(base+link);
 await page.getByRole('heading',{name:/Tokyo.*21 December 2026/}).waitFor();
 await page.locator('.ww-trip-day-weather-summary').waitFor();
 const checked=reports.forecast;
 await tools.getByRole('link',{name:'Currency',exact:true}).click();
 await page.getByRole('heading',{name:'Currency'}).waitFor();
 await tools.getByRole('link',{name:'Weather',exact:true}).click();
 await page.getByRole('heading',{name:/Tokyo.*21 December 2026/}).waitFor();
 await page.locator('.ww-trip-day-weather-summary').waitFor();
 assert.equal(page.url(),base+link);
 assert.equal(reports.forecast,checked);
});

test('Essentials switches the real workbench instead of an extra decorative stage',async t=>{
 const {page}=await open(t,390);
 await page.goto(base+'/travel-essentials');
 const tools=page.getByRole('navigation',{name:'Travel Essentials tools'});
 const weather=page.locator('.ww-weather-hero');
 await weather.getByRole('heading',{name:'Weather'}).waitFor();
 assert.equal(await weather.getByLabel('City or coordinates').count(),1);
 assert.equal(await weather.locator('canvas[data-weather-scene]').count(),1);
 await tools.getByRole('link',{name:'World Clock',exact:true}).click();
 await page.getByRole('region',{name:'My city clocks'}).waitFor();
 assert.equal(await page.locator('.ww-weather-hero').count(),0);
 await tools.getByRole('link',{name:'Currency',exact:true}).click();
 await page.getByLabel('Amount',{exact:true}).waitFor();
 assert.equal(await page.locator('main').count(),1);
 assert.equal(await page.locator('canvas[data-weather-scene]').count(),0);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

test('weather scenery follows real forecast codes, including storm and reduced-motion mode',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1024,height:850},reducedMotion:'reduce'});await page.clock.setFixedTime(new Date('2026-12-15T00:00:00Z'));let code=95;
 await page.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.hostname==='api.open-meteo.com')return r.fulfill({json:{timezone:'Asia/Tokyo',current:{time:'2026-12-15T09:00',temperature_2m:6,weather_code:code,is_day:1},daily:{time:['2026-12-15'],temperature_2m_max:[8],temperature_2m_min:[2],precipitation_probability_max:[80],weather_code:[code]}}});
  return firebaseVisual(r)||(url.origin===origin?r.continue():r.abort());
 });
 const url=base+'/travel-essentials?destination=Tokyo&lat=35.68&lng=139.69';
 const scenes=[[95,'storm'],[61,'rain'],[0,'clear'],[71,'snow'],[45,'fog']];
 const renders=new Set();
 for(const [next,scene] of scenes){
  code=next;await page.goto(url);
  const canvas=page.locator('canvas[data-weather-scene="'+scene+'"]');
  await canvas.waitFor();
  await page.waitForFunction(()=>{const img=document.querySelector('.ww-weather-hero img');return img?.complete&&img.naturalWidth>0;});
  const first=await canvas.evaluate(c=>c.toDataURL());
  await page.waitForTimeout(200);
  assert.equal(await canvas.evaluate(c=>c.toDataURL()),first,'reduced motion produces a still scene');
  renders.add(await page.locator('.ww-weather-hero img').getAttribute('src'));
  if(process.env.ESSENTIALS_SCREENSHOTS)await page.screenshot({path:process.env.ESSENTIALS_SCREENSHOTS+'/scene-'+scene+'.png'});
 }
 assert.ok(renders.size>=4);
 await page.emulateMedia({reducedMotion:'no-preference'});
 const fog=page.locator('canvas[data-weather-scene="fog"]');
 const frozen=await fog.evaluate(c=>c.toDataURL());
 await page.waitForFunction(frozen=>document.querySelector('canvas[data-weather-scene="fog"]').toDataURL()!==frozen,frozen);
 await page.getByRole('navigation',{name:'Travel Essentials tools'}).getByRole('link',{name:'World Clock',exact:true}).focus();await page.getByRole('navigation',{name:'Travel Essentials tools'}).getByRole('link',{name:'World Clock',exact:true}).click();
 await page.getByRole('region',{name:'My city clocks'}).waitFor();
 assert.equal(await page.locator('canvas[data-weather-scene]').count(),0);
});
