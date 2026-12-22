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
 await page.getByRole('combobox',{name:'City or coordinates'}).waitFor();
 await page.getByRole('heading',{name:'Chase the sunshine.'}).waitFor();
 assert.match(await page.locator('.ww-weather-hero').innerText(),/Tokyo[\s\S]*18°/);
 assert.equal(await page.locator('.ww-forecast-grid article').count(),0);
 recovered=true;
 await page.getByRole('button',{name:'Try again',exact:true}).click();
 await page.locator('.ww-forecast-grid article').getByText('Today',{exact:true}).waitFor();
 assert.match(await page.locator('.ww-weather-hero .ww-metrics').innerText(),/Rain today\s*34%/);
 assert.equal(new URL(page.url()).searchParams.get('destination'),'Tokyo');
});

for(const width of [390,1280])test('Weather keeps section headings left, forecast cards centered and packing copy naturally aligned at '+width,async t=>{
 const page=await open(t,width,()=>({
  time:['2026-12-13','2026-12-14','2026-12-15','2026-12-16','2026-12-17','2026-12-18','2026-12-19','invalid'],
  weather_code:[1,61,3,0,2,0,2,0],
  temperature_2m_max:[26,24,20,21,19,25,22,0],
  temperature_2m_min:[16,17,17,14,15,17,16,0],
  precipitation_probability_max:[42,55,0,0,2,0,1,0]
 }));
 await page.getByRole('heading',{name:'Your next 7 days',exact:true}).waitFor();
 const result=await page.evaluate(()=>{
  const align=sel=>Array.from(document.querySelectorAll(sel),el=>getComputedStyle(el).textAlign);
  const edges=selector=>{
   const cells=Array.from(document.querySelectorAll(selector),el=>el.getBoundingClientRect());
   return {first:cells[0].left,last:cells.at(-1).right};
  };
  return {
   headings:align('.ww-forecast>h2,.ww-forecast [data-service-state=partial] .ww-service-title,.ww-packing>h2,.ww-packing>p'),
   forecast:align('.ww-forecast-grid article'),
   cardHeadings:align('.ww-advice-grid h3'),
   paragraphs:align('.ww-advice-grid p'),
   forecastEdges:edges('.ww-forecast-grid article'),
   adviceEdges:edges('.ww-advice-grid article'),
   overflow:document.documentElement.scrollWidth>innerWidth
  };
 });
 assert.deepEqual(result.headings,['start','start','start','start']);
 assert.deepEqual(result.forecast,Array(7).fill('center'));
 assert.deepEqual(result.cardHeadings,Array(4).fill('center'));
 assert.deepEqual(result.paragraphs,Array(4).fill('start'));
 assert.ok(Math.abs(result.forecastEdges.first-result.adviceEdges.first)<1);
 assert.ok(Math.abs(result.forecastEdges.last-result.adviceEdges.last)<1);
 assert.equal(result.overflow,false);
});

for(const width of [320,834,1440])test('Weather uses the original guide travel photography without covering the forecast at '+width,async t=>{
 const browser=await chromium.launch();
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
 let code=0;
 await page.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='api.open-meteo.com')return r.fulfill({json:{timezone:'Asia/Tokyo',current:{...current,weather_code:code},daily:{time:['2026-12-13'],temperature_2m_max:[22],temperature_2m_min:[14],weather_code:[code],precipitation_probability_max:[code===0?0:90]}}});
  return u.origin===base.origin?r.continue():r.abort();
 });
 for(const [next,scene] of [[0,'weather'],[61,'rain']]){
  code=next;
  await page.goto(destination);
  await page.locator('.ww-weather-hero').getByText(next===0?'Clear sky':'Rain or showers',{exact:true}).waitFor();
  const photo=page.locator('.ww-weather-story img');
  await page.waitForFunction(({scene})=>{const img=document.querySelector('.ww-weather-story img');return img?.complete&&img.naturalWidth>0&&img.getAttribute('src').endsWith('/'+scene+'.webp');},{scene});
  assert.equal(await photo.getAttribute('alt'),'');
  const photoBox=await photo.boundingBox(),search=await page.getByRole('combobox',{name:'City or coordinates'}).boundingBox(),title=await page.getByRole('heading',{name:'Chase the sunshine.'}).boundingBox();
  assert.ok(photoBox.height>85&&photoBox.y+photoBox.height<=search.y);
  assert.ok(width>700?title.x+title.width<=photoBox.x+1:title.y+title.height<=photoBox.y);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  if(process.env.WEATHER_STORY_SCREENSHOTS)await page.screenshot({path:process.env.WEATHER_STORY_SCREENSHOTS+'/'+scene+'-'+width+'.png',fullPage:true});
 }
});
