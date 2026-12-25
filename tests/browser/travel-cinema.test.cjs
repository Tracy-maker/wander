const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const {firebaseVisual}=require('./fixtures/firebase-visual.cjs');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
if(!['127.0.0.1','localhost'].includes(base.hostname))throw Error('Use isolated local server.');
const forecast={timezone:'Asia/Tokyo',current:{time:'2026-12-22T15:00',temperature_2m:9,weather_code:0,apparent_temperature:7,is_day:1},daily:{time:['2026-12-22','2026-12-23'],temperature_2m_max:[10,12],temperature_2m_min:[4,5],weather_code:[0,2],precipitation_probability_max:[0,10]}};
for(const width of [320,390,834,1440])for(const clock of [false,true])test((clock?'Clock':'Weather')+' full-bleed cinematic hero contracts through normal scrolling at '+width,async t=>{
 const b=await chromium.launch();t.after(()=>b.close());const p=await b.newPage({viewport:{width,height:900},reducedMotion:'no-preference'});
 await p.clock.setFixedTime(new Date('2026-12-22T06:00:00Z'));
 if(clock)await p.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return type.startsWith('webgl')?null:original.call(this,type,...args);};});
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='api.open-meteo.com')return r.fulfill({json:forecast});return firebaseVisual(r)||(u.origin===base.origin?r.continue():r.abort());});
 await p.goto(new URL(clock?'/time':'/weather?destination=Tokyo&lat=35.68&lng=139.77',base).href);
 const hero=p.locator('.ww-essentials-cinema');await hero.waitFor();
 const geom=()=>hero.evaluate(e=>{const r=e.getBoundingClientRect();return {width:r.width,left:r.left,viewport:document.documentElement.clientWidth,shell:e.parentElement.clientWidth,radius:parseFloat(getComputedStyle(e).borderTopLeftRadius),scroll:document.documentElement.scrollWidth,progress:getComputedStyle(e).getPropertyValue('--ww-cinema-progress')};});
 const tabs=p.getByRole('navigation',{name:'Travel Essentials tools'});await tabs.waitFor({state:'attached'});assert.equal(await tabs.evaluate(el=>getComputedStyle(el).opacity),'1');
 for(const link of await tabs.getByRole('link').all()){assert.ok(await link.isVisible());await link.click({trial:true});}
 assert.ok(await hero.evaluate(e=>e.querySelector('h1').getBoundingClientRect().top>=document.querySelector('nav[aria-label="Travel Essentials tools"]').getBoundingClientRect().bottom-1));
 const band=await tabs.evaluate(el=>{const b=el.getBoundingClientRect(),header=document.querySelector('.ww-nav').getBoundingClientRect(),shell=el.parentElement.getBoundingClientRect();return {left:b.left,width:b.width,top:b.top,header:header.bottom,shellLeft:shell.left,shellWidth:shell.width,links:[...el.querySelectorAll('a')].map(a=>({w:a.getBoundingClientRect().width,h:a.getBoundingClientRect().height,y:a.getBoundingClientRect().top}))};});
 assert.ok(Math.abs(band.top-band.header)<2&&Math.abs(band.left-band.shellLeft)<2&&Math.abs(band.width-band.shellWidth)<2,JSON.stringify(band));
 assert.ok(band.links.every(l=>Math.abs(l.w-band.width/3)<2&&l.h>=44&&Math.abs(l.y-band.top)<2),JSON.stringify(band));
 const a=await geom();assert.ok(Math.abs(a.width-a.viewport)<2&&Math.abs(a.left)<2,JSON.stringify(a));assert.equal(a.scroll<=a.viewport+1,true);
 if(clock){
  // The approved interactive globe replaces the old full-hero Earth photograph;
  // retain real NASA textures in the map and verify the selected city tone.
  assert.equal(await hero.evaluate(el=>getComputedStyle(el).backgroundImage),'none');
  assert.match(await hero.getAttribute('data-clock-tone'),/^(dawn|day|dusk|night)$/);
  const map=hero.locator('.ww-world-svg');await map.waitFor({state:'attached'});
  const hrefs=await map.locator('image').evaluateAll(images=>images.map(i=>i.getAttribute('href')));
  assert.ok(hrefs.some(h=>/earth\/day\.webp/.test(h))&&hrefs.some(h=>/earth\/night\.webp/.test(h)),JSON.stringify(hrefs));
 }
 else {const img=hero.locator('img').first();await img.waitFor({state:'attached'});assert.match(await img.getAttribute('src'),/wanderwhiz-assets.web.app/);}
 await p.evaluate(()=>window.scrollTo(0,170));await p.waitForFunction(()=>{const p=Number(getComputedStyle(document.querySelector('.ww-essentials-cinema')).getPropertyValue('--ww-cinema-progress'));return p>0&&p<1;});
 assert.equal(await tabs.evaluate(el=>getComputedStyle(el).opacity),'1');
 const mid=await geom();assert.ok(mid.width<a.width&&mid.width>mid.shell,JSON.stringify(mid));
 await p.evaluate(()=>window.scrollTo(0,420));await p.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.ww-essentials-cinema')).getPropertyValue('--ww-cinema-progress'))===1);
 const c=await geom();assert.ok(Math.abs(c.width-c.shell)<2&&c.radius>10,JSON.stringify(c));assert.ok(c.scroll<=c.viewport+1);
 const next=p.locator('[data-cinema-next]');await next.scrollIntoViewIfNeeded();assert.ok(await next.isVisible());
 await p.evaluate(()=>scrollTo(0,0));await p.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.ww-essentials-cinema')).getPropertyValue('--ww-cinema-progress'))===0);
 assert.ok(Math.abs((await geom()).width-a.width)<2);await tabs.getByRole('link',{name:'Currency',exact:true}).click({trial:true});assert.equal(await tabs.evaluate(el=>getComputedStyle(el).opacity),'1');
 await p.emulateMedia({reducedMotion:'reduce'});await p.waitForFunction(()=>{const e=document.querySelector('.ww-essentials-cinema');return Math.abs(e.getBoundingClientRect().width-e.parentElement.clientWidth)<2;});
 assert.ok(Math.abs((await geom()).width-c.shell)<2);
});
