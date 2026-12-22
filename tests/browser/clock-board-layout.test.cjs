const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
const forecast={timezone:'Australia/Melbourne',current:{time:'2026-12-16T22:00',temperature_2m:19,apparent_temperature:18,relative_humidity_2m:60,weather_code:61,wind_speed_10m:20,is_day:0},daily:{time:['2026-12-16'],temperature_2m_max:[22],temperature_2m_min:[14],precipitation_probability_max:[80],weather_code:[61]}};

for(const width of [320,375,390,430,768,1024,1280,1440,1920])test('Clock comparison keeps city, time and actions readable at '+width,async t=>{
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
 const metrics=await board.locator('.ww-atlas-note').evaluateAll(notes=>notes.map(note=>{
  const box=note.getBoundingClientRect(),time=note.querySelector('strong').getBoundingClientRect();
  return {top:box.top,left:box.left,right:box.right,bottom:box.bottom,background:getComputedStyle(note).backgroundColor,inside:time.left>=box.left-1&&time.right<=box.right+1,at:Number(note.dataset.at)};
 }));
 assert.equal(metrics.length,4);
 assert.ok(metrics.every(note=>note.inside&&note.background==='rgba(0, 0, 0, 0)'),JSON.stringify(metrics));
 assert.deepEqual(metrics.map(n=>n.at),metrics.map(n=>n.at).sort((a,b)=>a-b));
 for(let i=0;i<metrics.length;i++)for(let j=i+1;j<metrics.length;j++)assert.ok(metrics[i].right<=metrics[j].left+1||metrics[j].right<=metrics[i].left+1||metrics[i].bottom<=metrics[j].top+1||metrics[j].bottom<=metrics[i].top+1,'timeline labels never overlap '+JSON.stringify(metrics));
 assert.equal(await board.getByRole('article',{name:'Device local time'}).count(),1);
 assert.equal(await board.getByRole('button',{name:'Update location',exact:true}).count(),1);
 assert.equal(await local.getByText('Update location',{exact:true}).count(),0);
 assert.equal(await board.locator('.ww-atlas-rail i').count(),4);
 assert.ok((await local.getByRole('button',{name:'Update location'}).boundingBox()).height>=44);
 if(process.env.CLOCK_BOARD_SCREENSHOTS){
  await board.getByText(/19°C/).first().waitFor();
  await board.evaluate(node=>document.activeElement?.blur());
  await board.screenshot({path:process.env.CLOCK_BOARD_SCREENSHOTS+'/clock-'+width+'.png'});
 }
 await page.evaluate(()=>document.documentElement.style.fontSize='200%');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

for(const width of [320,390])test('mobile timeline keeps all actual saved clocks and city search actions',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:820},isMobile:true,hasTouch:true,reducedMotion:'reduce',timezoneId:'Asia/Tokyo'});
 await page.clock.setFixedTime(new Date('2026-12-16T11:35:06Z'));
 await page.route('**/*',r=>new URL(r.request().url()).origin===base.origin?r.continue():r.abort());
 await page.goto(base.origin+'/time');
 const board=page.getByRole('region',{name:'My city clocks'});
 const local=board.getByRole('article',{name:'Device local time'});
 assert.equal(await local.locator('strong').textContent(),'20:35:06');
 assert.equal(await board.getByText('Melbourne',{exact:true}).count(),0,'no unsaved featured city');
 await board.getByRole('button',{name:'Tokyo',exact:true}).waitFor();
 const input=board.getByRole('combobox',{name:'Find a clock city'});
 await input.fill('Sydney');
 await page.getByRole('option',{name:/Sydney/}).first().waitFor();
 await input.press('ArrowDown');
 await input.press('Enter');
 const home=page.getByRole('button',{name:'Set as home',exact:true}),save=page.getByRole('button',{name:'Add favorite',exact:true});
 await home.scrollIntoViewIfNeeded();
 const [a,b]=await Promise.all([home.boundingBox(),save.boundingBox()]);
 assert.ok(a.height>=44&&b.height>=44&&a.x+a.width<b.x&&Math.abs(a.y-b.y)<1);
 await home.tap();
 await board.getByRole('button',{name:'Sydney',exact:true}).waitFor();
 assert.equal(await local.count(),1);
 assert.equal(await board.locator('.ww-atlas-note').count(),4);
 assert.equal(await board.getByRole('button',{name:'Sydney',exact:true}).count(),1);
});
