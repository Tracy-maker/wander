const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const {firebaseVisual}=require('./fixtures/firebase-visual.cjs');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
if(!['localhost','127.0.0.1'].includes(base.hostname))throw Error('Local test server required.');
for(const width of [390,1440])test('stale Weather response is not current and retry recovers at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce'});
 await page.clock.setFixedTime(new Date('2026-12-25T03:00:00Z'));
 let calls=0;
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='api.open-meteo.com')return route.fulfill({json:{timezone:'Asia/Singapore',current:{time:++calls===1?'2026-12-20T12:00':'2026-12-25T11:00',temperature_2m:30,weather_code:0},daily:{time:['2026-12-25','2026-12-26'],temperature_2m_max:[31,29],temperature_2m_min:[24,23],weather_code:[0,61]}}});
  return firebaseVisual(route)||(url.origin===base.origin?route.continue():route.abort());
 });
 await page.goto(new URL('/weather?destination=Singapore&lat=1.35&lng=103.82',base).href);
 await page.getByText(/returned observation is outdated/).waitFor();
 assert.equal(await page.locator('.ww-weather-main').count(),0);
 assert.equal(await page.locator('.ww-packing').count(),0);
 await page.getByRole('button',{name:'Try again',exact:true}).click();
 await page.getByRole('heading',{name:'Your next 7 days'}).waitFor();
 assert.equal(await page.locator('.ww-forecast-grid article').count(),2);
 assert.match(await page.locator('.ww-weather-main').innerText(),/30°/);
 assert.equal(calls,2);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});
