const {firebaseVisual}=require('./fixtures/firebase-visual.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
if(!['127.0.0.1','localhost'].includes(base.hostname))throw Error('Loopback only.');

test('the real World Clock map and live city readout change together at phone, tablet and desktop sizes',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 for(const width of [320,834,1440]){
  const page=await browser.newPage({viewport:{width,height:950},reducedMotion:'reduce'});
  await page.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return type.startsWith('webgl')?null:original.call(this,type,...args);};});
  await page.clock.setFixedTime(new Date('2026-06-21T12:00:00Z'));
  await page.route('**/*',r=>firebaseVisual(r)||(new URL(r.request().url()).origin===base.origin?r.continue():r.abort()));
  const photos=['day','night'].map(kind=>page.waitForResponse(r=>r.url().endsWith('/visuals/earth/'+kind+'.webp')&&r.ok()));
  await page.goto(new URL('/time',base).href);
  await Promise.all(photos);
  const stage=page.locator('.ww-solar-observatory');
  await stage.getByRole('heading',{name:'World Clock',exact:true}).waitFor();
  const board=page.getByRole('region',{name:'My city clocks'});
  const map=stage.getByRole('group',{name:/World map with approximate daylight/});
  assert.ok((await map.boundingBox()).y<(await board.boundingBox()).y,'the real daylight map comes before saved clocks');
  assert.equal(await stage.getAttribute('data-clock-phase'),'local');
  const controls=stage.getByRole('navigation',{name:'Quick world clocks'});
  await controls.getByRole('button',{name:'London'}).click();
  assert.equal(await stage.getAttribute('data-clock-phase'),'day');
  assert.equal(await stage.locator('.ww-solar-time').innerText(),'13:00:00');
  const tokyo=map.getByRole('button',{name:/Tokyo 21:00:00/});
  await tokyo.press('Enter');
  assert.equal(await stage.getAttribute('data-clock-phase'),'night');
  assert.equal(await tokyo.getAttribute('aria-pressed'),'true');
  assert.equal(await stage.locator('.ww-solar-time').innerText(),'21:00:00');
  assert.equal(await controls.getByRole('button',{name:'Tokyo'}).getAttribute('aria-pressed'),'true');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  if(process.env.SOLAR_CLOCK_SCREENSHOTS)await stage.screenshot({path:process.env.SOLAR_CLOCK_SCREENSHOTS+'/world-clock-night-'+width+'.png'});
  await controls.getByRole('button',{name:'London'}).click();
  if(process.env.SOLAR_CLOCK_SCREENSHOTS)await stage.screenshot({path:process.env.SOLAR_CLOCK_SCREENSHOTS+'/world-clock-day-'+width+'.png'});
  await page.close();
 }
});

test('quick world clocks omit only the recognized local city and restore it after relocation',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:1440,height:900},permissions:['geolocation'],geolocation:{latitude:-37.81,longitude:144.96}});
 await context.addInitScript(()=>{const g=navigator.geolocation;const get=g.getCurrentPosition.bind(g);g.getCurrentPosition=(ok,fail,options)=>get(ok,fail,{...options,maximumAge:0});});
 const page=await context.newPage();
 let city={name:'Melbourne',country:'Australia',zone:'Australia/Melbourne',lat:-37.81,lng:144.96};
 await page.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.pathname==='/api/city-guide'&&u.searchParams.get('mode')==='local')return r.fulfill({json:{city}});
  return firebaseVisual(r)||(u.origin===base.origin?r.continue():r.abort());
 });
 await page.goto(new URL('/time',base).href);
 const quick=page.getByRole('navigation',{name:'Quick world clocks'}),local=page.getByRole('article',{name:'Device local time'});
 await local.getByText('Melbourne',{exact:true}).waitFor();
 assert.equal(await quick.getByRole('button',{name:'Melbourne',exact:true}).count(),0);
 assert.equal(await quick.getByRole('button',{name:'Local time',exact:true}).count(),1);
 assert.equal(await quick.getByRole('button',{name:'Tokyo',exact:true}).count(),1);
 city={name:'Sydney',country:'Australia',zone:'Australia/Sydney',lat:-33.87,lng:151.21};
 await context.setGeolocation({latitude:-33.87,longitude:151.21});
 await local.getByRole('button',{name:'Update location'}).click();
 await local.getByText('Sydney',{exact:true}).waitFor();
 assert.equal(await quick.getByRole('button',{name:'Melbourne',exact:true}).count(),1);
 await context.close();
});
