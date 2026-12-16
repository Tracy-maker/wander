const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
const forecast={timezone:'Australia/Melbourne',current:{time:'2026-12-16T22:00',temperature_2m:19,apparent_temperature:18,relative_humidity_2m:60,weather_code:61,wind_speed_10m:20,is_day:0},daily:{time:['2026-12-16'],temperature_2m_max:[22],temperature_2m_min:[14],precipitation_probability_max:[80],weather_code:[61]}};

for(const width of [320,390,768,1024,1440,1920])test('Clock comparison keeps city, time and actions readable at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:1050},timezoneId:'Australia/Melbourne',hasTouch:width<600});
 await page.clock.setFixedTime(new Date('2026-12-16T11:35:06Z'));
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:ok=>ok({coords:{latitude:-37.8136,longitude:144.9631}})}});
 });
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.pathname==='/v1/forecast')return route.fulfill({json:forecast});
  if(u.pathname==='/api/city-guide'&&u.searchParams.get('mode')==='local')return route.fulfill({json:{city:{name:'Melbourne',lat:-37.8136,lng:144.9631,zone:'Australia/Melbourne',country:'AU'}}});
  return u.origin===base.origin?route.continue():route.abort();
 });
 await page.goto(base.origin+'/time');
 const board=page.getByRole('region',{name:'My city clocks'});
 const local=board.getByRole('article',{name:'Device local time'});
 await local.getByRole('button',{name:'Use my location'}).click();
 await local.getByText('Melbourne',{exact:true}).waitFor();
 const readout=local.locator('strong');
 assert.equal(await readout.textContent(),'22:35:06');
 assert.equal(await page.locator('.ww-local').count(),0);
 assert.ok((await board.getByRole('combobox',{name:'Find a clock city'}).boundingBox()).y<(await local.boundingBox()).y);
 const save=board.getByRole('button',{name:'London',exact:true});
 await save.focus();await save.press('Enter');
 await page.getByRole('heading',{name:'London',exact:true}).waitFor();
 const metrics=await board.locator('.ww-saved-city').evaluateAll(cards=>cards.map(card=>{
  const box=card.getBoundingClientRect(),time=card.querySelector('strong').getBoundingClientRect();
  return {top:box.top,height:box.height,background:getComputedStyle(card).backgroundColor,readout:time.top,inside:time.left>=box.left&&time.right<=box.right+1};
 }));
 assert.equal(metrics.length,4);
 assert.ok(metrics.every(card=>card.inside));
 assert.equal(metrics[0].background,'rgb(24, 63, 67)');
 assert.ok(metrics.slice(1).every(card=>card.background==='rgb(245, 247, 239)'));
 assert.equal(await board.getByRole('article',{name:'Device local time'}).count(),1);
 assert.equal(await board.getByRole('button',{name:'Update location',exact:true}).count(),1);
 assert.equal(await local.getByText('Update location',{exact:true}).count(),0,'known location offers only a quiet icon, not a repeat prompt');
 if(width>=1100){
  assert.ok(metrics.every(card=>Math.abs(card.top-metrics[0].top)<1&&Math.abs(card.height-metrics[0].height)<1));
  assert.ok(metrics.every(card=>Math.abs(card.readout-metrics[0].readout)<1));
 }else if(width>=600){
  assert.ok(Math.abs(metrics[0].top-metrics[1].top)<1&&Math.abs(metrics[2].top-metrics[3].top)<1&&metrics[2].top>metrics[0].top);
 }
 assert.ok((await local.getByRole('button',{name:'Update location'}).boundingBox()).height>=44);
 if(process.env.CLOCK_BOARD_SCREENSHOTS){
  await board.getByText(/19°C/).first().waitFor();
  await board.evaluate(node=>document.activeElement?.blur());
  await board.screenshot({path:process.env.CLOCK_BOARD_SCREENSHOTS+'/clock-'+width+'.png'});
 }
 await page.evaluate(()=>document.documentElement.style.fontSize='200%');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});
