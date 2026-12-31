const {firebaseVisual}=require('./fixtures/firebase-visual.cjs');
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
  return firebaseVisual(route)||(url.origin===base.origin?route.continue():route.abort());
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
 assert.match(await cards.nth(0).innerText(),/^Mon[\s\S]*24°\s*10°[\s\S]*52%/);
 await cards.nth(0).getByRole('img',{name:'Fog'}).waitFor();
 assert.match(await cards.nth(1).innerText(),/^Tue[\s\S]*13°\s*4°[\s\S]*31%/);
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
 await page.getByRole('heading',{name:'Weather'}).waitFor();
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
   const bounds=document.querySelector(selector).parentElement.getBoundingClientRect();
   return {first:Math.min(...cells.map(c=>c.left))-bounds.left,last:Math.max(...cells.map(c=>c.right))-bounds.right};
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
 assert.deepEqual(result.headings,Array(5).fill('start'));
 assert.deepEqual(result.forecast,Array(7).fill('center'));
 assert.deepEqual(result.cardHeadings,Array(4).fill('start'));
 assert.deepEqual(result.paragraphs,Array(2).fill('start'));
 assert.ok(Math.abs(result.forecastEdges.first)<1&&Math.abs(result.forecastEdges.last)<1);
 assert.ok(Math.abs(result.adviceEdges.first)<1&&Math.abs(result.adviceEdges.last)<1);
 assert.equal(result.overflow,false);
});

for(const width of [320,834,1440])test('Weather atmosphere follows the reported conditions without decorative people at '+width,async t=>{
 const browser=await chromium.launch();
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
 await page.clock.setFixedTime(new Date('2026-12-13T04:00:00Z'));
 let code=0,isDay=1;
 await page.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='api.open-meteo.com')return r.fulfill({json:{timezone:'Asia/Tokyo',current:{...current,weather_code:code,is_day:isDay},daily:{time:['2026-12-13'],temperature_2m_max:[22],temperature_2m_min:[14],weather_code:[code],precipitation_probability_max:[code===0?0:90]}}});
  return firebaseVisual(r)||(u.origin===base.origin?r.continue():r.abort());
 });
 const looks=new Set();
 for(const [next,day,sky] of [[0,1,'clear'],[61,1,'rain'],[3,1,'cloud'],[71,1,'snow'],[0,0,'night']]){
  code=next;isDay=day;
  await page.goto(destination);
  const card=page.locator('.ww-weather-hero[data-sky="'+sky+'"]');
  await card.waitFor();
  assert.equal(await page.locator('.ww-heading img').count(),0);
  const photo=card.locator('img');
  await photo.waitFor();
  await page.waitForFunction(()=>{const img=document.querySelector('.ww-weather-hero img');return img?.complete&&img.naturalWidth>0;});
  const canvas=card.locator('canvas[data-weather-scene="'+sky+'"]');
  await canvas.waitFor();
  looks.add(await photo.getAttribute('src'));
  assert.ok(await page.getByRole('combobox',{name:'City or coordinates'}).isVisible());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  if(process.env.WEATHER_STORY_SCREENSHOTS)await page.screenshot({path:process.env.WEATHER_STORY_SCREENSHOTS+'/'+sky+'-'+width+'.png',fullPage:true});
 }
 assert.equal(looks.size,5);
});


test('The actual forecast canvas can preview a selected future day without another request',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:850},reducedMotion:'reduce'});
 await page.clock.setFixedTime(new Date('2026-12-13T04:00:00Z'));
 let calls=0;
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='api.open-meteo.com'){
   calls++;
   return route.fulfill({json:{timezone:'Asia/Tokyo',current:{...current,weather_code:0},daily:{time:['2026-12-13','2026-12-14'],temperature_2m_max:[22,10],temperature_2m_min:[14,5],weather_code:[0,95],precipitation_probability_max:[0,90]}}});
  }
  return firebaseVisual(route)||(url.origin===base.origin?route.continue():route.abort());
 });
 await page.goto(destination);
 await page.locator('.ww-weather-hero canvas[data-weather-scene="clear"]').waitFor();
 const before=calls;
 const next=page.locator('.ww-forecast-grid article').nth(1).getByRole('button');
 await next.focus();await next.press('Enter');
 assert.equal(await next.getAttribute('aria-pressed'),'true');
 await page.locator('.ww-weather-hero canvas[data-weather-scene="storm"]').waitFor();
 await page.locator('.ww-weather-hero').getByText(/Rain 90%/).waitFor();
 await page.locator('.ww-packing').getByText(/Give thunderstorms some room/).waitFor();
 await page.locator('.ww-packing').getByText(/not lightning protection/).waitFor();
 await page.getByRole('button',{name:'Back to current weather'}).click();
 await page.locator('.ww-weather-hero canvas[data-weather-scene="clear"]').waitFor();
 assert.equal(calls,before);
});

test('Dalian uses real matched city photos only for eligible daylight and falls back on failed image or storms',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:834,height:850},reducedMotion:'reduce'});
 await page.clock.setFixedTime(new Date('2026-12-13T05:00:00Z'));
 let code=0,day=1,fail=false;
 await page.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='api.open-meteo.com')return r.fulfill({json:{timezone:'Asia/Shanghai',current:{...current,weather_code:code,is_day:day},daily:{time:['2026-12-13'],temperature_2m_max:[22],temperature_2m_min:[14],weather_code:[code],precipitation_probability_max:[0]}}});
  if(fail&&u.pathname.includes('/cities/'))return r.abort();
  return firebaseVisual(r)||(u.origin===base.origin?r.continue():r.abort());
 });
 const url=new URL('/weather?destination=Dalian&lat=38.914&lng=121.614',base).href;
 await page.goto(url);
 const photo=page.locator('.ww-weather-hero img');await page.waitForFunction(()=>document.querySelector('.ww-weather-hero img')?.getAttribute('src')?.endsWith('dalian-day.webp'));
 assert.match(await page.locator('.ww-weather-hero').innerText(),/Dalian · archival photo/);
 assert.match(await page.getByRole('link',{name:'NASA satellite view ↗'}).getAttribute('href'),/^https:\/\/worldview.earthdata.nasa.gov/);
 day=0;await page.goto(url);
 await page.waitForFunction(()=>document.querySelector('.ww-weather-hero img')?.getAttribute('src')?.endsWith('dalian-night.webp'));
 fail=true;await page.goto(url);
 await page.waitForFunction(()=>document.querySelector('.ww-weather-hero img')?.getAttribute('src')?.endsWith('/weather/night.webp'));
 assert.doesNotMatch(await page.locator('.ww-weather-hero').innerText(),/Dalian · archival photo/);
 fail=false;code=95;await page.goto(url);
 await page.waitForFunction(()=>document.querySelector('.ww-weather-hero img')?.getAttribute('src')?.endsWith('/weather/storm.webp'));
 assert.doesNotMatch(await page.locator('.ww-weather-hero').innerText(),/Dalian · archival photo/);
});

for(const width of [390,834,1280,1440])test('full-width packing advice remains readable without a duplicate Pip panel at '+width,async t=>{
 const page=await open(t,width,()=>({time:['2026-12-13'],weather_code:[1],temperature_2m_max:[39],temperature_2m_min:[27],precipitation_probability_max:[0]}));
 await page.getByRole('heading',{name:'Dress and pack for your day'}).waitFor();
 assert.equal(await page.getByRole('region',{name:'Travel tips for your day'}).count(),0);
 const result=await page.evaluate(()=>{
  const packing=document.querySelector('.ww-packing'),forecast=document.querySelector('.ww-forecast'),article=[...packing.querySelectorAll('.ww-advice-grid article')];
  const a=packing.getBoundingClientRect(),b=forecast.getBoundingClientRect(),rects=article.map(e=>e.getBoundingClientRect());
  return {left:a.left,forecastLeft:b.left,aw:a.width,fw:b.width,columns:rects.filter(x=>Math.abs(x.top-rects[0].top)<1).length,minWidth:Math.min(...rects.map(x=>x.width)),overflow:document.documentElement.scrollWidth>innerWidth+1};
 });
 assert.equal(result.overflow,false);
 assert.ok(Math.abs(result.aw-result.fw)<2&&Math.abs(result.left-result.forecastLeft)<2);
 assert.equal(result.columns,2);
 assert.ok(result.minWidth>=130);
 const search=page.locator('.ww-weather-search');
 assert.ok(await search.isVisible());
 assert.equal(await search.getByRole('button',{name:'Search',exact:true}).isVisible(),true);
 assert.equal(await search.getByRole('button',{name:/Use my location/}).isVisible(),true);
 const geometry=await search.evaluate(el=>{const input=el.querySelector('input'),a=el.querySelector('button[type=submit]'),b=el.querySelector('.ww-weather-search-locate'),form=el.querySelector('form');return {input:input.getBoundingClientRect().toJSON(),a:a.getBoundingClientRect().toJSON(),b:b.getBoundingClientRect().toJSON(),bgA:getComputedStyle(a).backgroundColor,bgB:getComputedStyle(b).backgroundColor,form:getComputedStyle(form).borderRadius,controlRadius:getComputedStyle(form).getPropertyValue('--ww-control-radius').trim()};});
 assert.ok(geometry.a.right<=geometry.input.left+1&&geometry.input.right<=geometry.b.left+1);
 assert.ok(Math.abs(geometry.a.y-geometry.b.y)<2&&geometry.a.height>=44&&geometry.b.height>=44);
 assert.equal(geometry.bgA,'rgba(0, 0, 0, 0)');assert.equal(geometry.bgB,'rgba(0, 0, 0, 0)');
 assert.equal(geometry.form,geometry.controlRadius,'Weather search uses the shared control radius');
 if(process.env.WEATHER_SEARCH_SCREENSHOTS)await page.screenshot({path:process.env.WEATHER_SEARCH_SCREENSHOTS+'/search-'+width+'.png',fullPage:true});

});
