const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {firebaseVisual}=require('./fixtures/firebase-visual.cjs');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
if(!['127.0.0.1','localhost'].includes(base.hostname))throw Error('Loopback only.');
for(const scenario of ['no WebGL','texture failure'])test('World Clock retains the selectable 2D map with '+scenario,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:850},reducedMotion:'no-preference'});
 if(scenario==='no WebGL')await page.addInitScript(()=>{
  const original=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(type,...args){return type.startsWith('webgl')?null:original.call(this,type,...args);};
 });
 const lazyRequests=[];
 page.on('request',request=>{if(/WorldGlobe\.[a-f0-9]+\.chunk\.js/.test(request.url()))lazyRequests.push(request.url());});
 await page.route('**/*',route=>{
  if(scenario==='texture failure'&&route.request().url().includes('/earth-textures/v1/earth/'))return route.abort();
  return firebaseVisual(route)||(new URL(route.request().url()).origin===base.origin?route.continue():route.abort());
 });
 await page.clock.setFixedTime(new Date('2026-06-21T12:00:00Z'));
 await page.goto(new URL('/time',base).href);
 const map=page.getByRole('group',{name:/World map with approximate daylight/});
 await map.waitFor();
 await page.getByRole('button',{name:'Retry 3D globe',exact:true}).waitFor();
 await page.getByRole('navigation',{name:'Quick world clocks'}).getByRole('button',{name:'Tokyo',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('.ww-solar-time')?.textContent==='21:00:00');
 await map.getByRole('button',{name:/London 13:00:00/}).press('Enter');
 assert.equal(await page.locator('.ww-solar-time').textContent(),'13:00:00');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(scenario!=='texture failure')assert.equal(lazyRequests.length,0,'fallback does not import WebGL runtime');
});

test('selected city naturally changes local World Clock tones without changing navigation',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
 await page.route('**/*',route=>firebaseVisual(route)||(new URL(route.request().url()).origin===base.origin?route.continue():route.abort()));
 await page.clock.setFixedTime(new Date('2026-06-21T12:00:00Z'));
 await page.goto(new URL('/time',base).href);
 await page.getByRole('navigation',{name:'Quick world clocks'}).getByRole('button',{name:'London',exact:true}).click();
 const stage=page.locator('.ww-solar-observatory');
 const navigation=page.getByRole('navigation',{name:'Travel Essentials tools'});
 const navBefore=await navigation.evaluate(e=>getComputedStyle(e).backgroundColor);
 const colors=[];
 for(const [time,tone] of [['12:00','day'],['03:30','dawn'],['20:30','dusk'],['23:45','night']]){
  await page.clock.setFixedTime(new Date('2026-06-21T'+time+':00Z'));
  await page.waitForFunction(t=>document.querySelector('.ww-solar-observatory')?.dataset.clockTone===t,tone);
  colors.push(await stage.evaluate(e=>getComputedStyle(e).backgroundColor));
  assert.equal(await navigation.evaluate(e=>getComputedStyle(e).backgroundColor),navBefore);
 }
 assert.equal(new Set(colors).size,4);
});

for(const width of [320,390])test('2D fallback reason and retry remain readable and tappable at 200% text '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
 await page.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return type.startsWith('webgl')?null:original.call(this,type,...args);};});
 await page.route('**/*',route=>firebaseVisual(route)||(new URL(route.request().url()).origin===base.origin?route.continue():route.abort()));
 await page.goto(new URL('/time',base).href);
 const retry=page.getByRole('button',{name:'Retry 3D globe',exact:true});await retry.waitFor();
 await page.addStyleTag({content:'html {font-size:200% !important}'});
 const status=page.getByRole('status').filter({hasText:'3D graphics unavailable'});
 const a=await status.boundingBox(),b=await retry.boundingBox(),map=await page.locator('[data-globe]').boundingBox();
 assert.ok(a&&b&&map&&b.height>=44&&b.x>=0&&b.x+b.width<=width+1);
 assert.ok(a.y>=map.y+map.height-1,'the message cannot cover the map');
 assert.ok(a.x+a.width<=b.x+1||a.y+a.height<=b.y+1,'message and retry may not overlap');
 await retry.click();await retry.waitFor();
});

test('background World Clock stops its timer and refreshes directly to current time on return',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:900},reducedMotion:'reduce'});
 const external=[];
 await page.addInitScript(()=>{
  let background=false;
  Object.defineProperty(document,'hidden',{configurable:true,get:()=>background});
  window.setClockBackground=value=>{background=value;document.dispatchEvent(new Event('visibilitychange'));};
  const original=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(type,...args){return type.startsWith('webgl')?null:original.call(this,type,...args);};
 });
 await page.route('**/*',route=>{const url=new URL(route.request().url());if(url.hostname==='api.open-meteo.com'){external.push(url.href);return route.abort();}return firebaseVisual(route)||(url.origin===base.origin?route.continue():route.abort());});
 await page.clock.install({time:new Date('2026-06-21T12:00:00Z')});
 await page.goto(new URL('/time',base).href);
 await page.getByRole('navigation',{name:'Quick world clocks'}).getByRole('button',{name:'Tokyo',exact:true}).click();
 const time=page.locator('.ww-solar-time');await time.waitFor();
 await page.evaluate(()=>window.setClockBackground(true));const frozen=await time.innerText();const requests=external.length;
 await page.clock.fastForward(16*60*1000);
 assert.equal(await time.innerText(),frozen,'hidden clock does not tick');assert.equal(external.length,requests,'hidden tab does not issue scheduled forecasts');
 await page.evaluate(()=>window.setClockBackground(false));
 await page.waitForFunction(()=>document.querySelector('.ww-solar-time')?.textContent.startsWith('21:16:'));
});

test('a quick foreground return preserves the original fifteen-minute forecast expiry',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:900},reducedMotion:'reduce'});
 const requests=[];
 await page.addInitScript(()=>{
  let background=false;
  Object.defineProperty(document,'hidden',{configurable:true,get:()=>background});
  window.setClockBackground=value=>{background=value;document.dispatchEvent(new Event('visibilitychange'));};
  const original=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(type,...args){return type.startsWith('webgl')?null:original.call(this,type,...args);};
 });
 await page.route('**/*',route=>{const url=new URL(route.request().url());if(url.hostname==='api.open-meteo.com'){requests.push(url.href);return route.abort();}return firebaseVisual(route)||(url.origin===base.origin?route.continue():route.abort());});
 await page.clock.install({time:new Date('2026-06-21T12:00:00Z')});
 await page.goto(new URL('/time',base).href);
 for(let i=0;i<50&&requests.length<3;i++)await page.waitForTimeout(100);
 assert.ok(requests.length>=3,'the three default saved cities were queried');await page.waitForTimeout(400);const initial=requests.length;
 await page.clock.fastForward(14*60*1000);
 await page.evaluate(()=>window.setClockBackground(true));await page.clock.fastForward(30*1000);
 await page.evaluate(()=>window.setClockBackground(false));await page.waitForTimeout(100);
 assert.equal(requests.length,initial,'short foreground return does not immediately refetch');
 await page.clock.fastForward(35*1000);
 for(let i=0;i<50&&requests.length===initial;i++)await page.waitForTimeout(100);
 assert.ok(requests.length>initial,'the original freshness deadline still triggers refresh');
});
