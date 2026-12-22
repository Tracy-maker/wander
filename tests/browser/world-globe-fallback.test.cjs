const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {firebaseVisual}=require('./fixtures/firebase-visual.cjs');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
if(!['127.0.0.1','localhost'].includes(base.hostname))throw Error('Loopback only.');
for(const scenario of ['no WebGL','reduced motion','low memory','texture failure'])test('World Clock retains the selectable 2D map with '+scenario,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:850},reducedMotion:scenario==='reduced motion'?'reduce':'no-preference'});
 if(scenario==='low memory')await page.addInitScript(()=>Object.defineProperty(navigator,'deviceMemory',{get:()=>2}));
 if(scenario==='no WebGL')await page.addInitScript(()=>{
  const original=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(type,...args){return type.startsWith('webgl')?null:original.call(this,type,...args);};
 });
 const lazyRequests=[];
 page.on('request',request=>{if(/WorldGlobe\.[a-f0-9]+\.chunk\.js/.test(request.url()))lazyRequests.push(request.url());});
 await page.route('**/*',route=>{
  if(scenario==='texture failure'&&route.request().url().includes('/visuals/earth/'))return route.abort();
  return firebaseVisual(route)||(new URL(route.request().url()).origin===base.origin?route.continue():route.abort());
 });
 await page.clock.setFixedTime(new Date('2026-06-21T12:00:00Z'));
 await page.goto(new URL('/time',base).href);
 const map=page.getByRole('group',{name:/World map with approximate daylight/});
 await map.waitFor();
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
