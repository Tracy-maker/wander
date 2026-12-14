const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
if(!['localhost','127.0.0.1'].includes(base.hostname)) throw Error('Local test server required.');

const destination=new URL('/weather?destination=Tokyo&lat=35.68&lng=139.77',base).href;
const current={time:'2026-12-13T13:00',temperature_2m:18,weather_code:1,is_day:1};
const payload=daily=>({timezone:'Asia/Tokyo',current,daily});

async function open(t,width,getDaily){
 const browser=await chromium.launch();
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:850},hasTouch:width<500,isMobile:width<500});
 await page.clock.setFixedTime(new Date('2026-12-13T04:00:00Z'));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='api.open-meteo.com')return route.fulfill({json:payload(getDaily())});
  return url.origin===base.origin?route.continue():route.abort();
 });
 await page.goto(destination);
 await page.getByRole('heading',{name:'Tokyo',exact:true}).waitFor();
 return page;
}

test('Weather reads valid dates in order without shifting metrics or labelling tomorrow Today',async t=>{
 const page=await open(t,390,()=>({
  time:['',null,'2026-12-15','bad-date','2026-12-14','2026-02-30','2026-12-14'],
  temperature_2m_max:[91,92,13,93,24,94,99],temperature_2m_min:[91,92,4,93,10,94,99],
  precipitation_probability_max:[91,92,31,93,52,94,99],weather_code:[0,0,0,0,45,0,95]
 }));
 await page.getByText('Some daily forecasts were missing or incomplete.',{exact:true}).waitFor();
 const cards=page.locator('.ww-forecast-grid article');
 assert.equal(await cards.count(),2);
 assert.match(await cards.nth(0).innerText(),/^Mon[\s\S]*24°\s*10°[\s\S]*Rain 52%/);
 await cards.nth(0).getByRole('img',{name:'Fog'}).waitFor();
 assert.match(await cards.nth(1).innerText(),/^Tue[\s\S]*13°\s*4°[\s\S]*Rain 31%/);
 await cards.nth(1).getByRole('img',{name:'Clear sky'}).waitFor();
 assert.match(await page.locator('.ww-weather-hero .ww-metrics').innerText(),/Rain today\s*—/);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
});

test('Weather retains current conditions, the chosen city and search when all daily dates are invalid, and can retry',async t=>{
 let recovered=false;
 const page=await open(t,1280,()=>recovered?{
  time:['2026-12-13'],temperature_2m_max:[22],temperature_2m_min:[10],weather_code:[45],precipitation_probability_max:[34]
 }:{
  time:['',null,'bad-date'],temperature_2m_max:[75,74,73],weather_code:[95,95,95]
 });
 await page.getByText('Daily forecast unavailable.',{exact:true}).waitFor();
 await page.getByRole('textbox',{name:'City or coordinates'}).waitFor();
 await page.getByRole('heading',{name:'Chase the sunshine.'}).waitFor();
 assert.match(await page.locator('.ww-weather-hero').innerText(),/Tokyo[\s\S]*18°/);
 assert.equal(await page.locator('.ww-forecast-grid article').count(),0);
 recovered=true;
 await page.getByRole('button',{name:'Try again',exact:true}).click();
 await page.locator('.ww-forecast-grid article').getByText('Today',{exact:true}).waitFor();
 assert.match(await page.locator('.ww-weather-hero .ww-metrics').innerText(),/Rain today\s*34%/);
 assert.equal(new URL(page.url()).searchParams.get('destination'),'Tokyo');
});
