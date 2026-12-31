const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
const url=new URL(base);
if(!['127.0.0.1','localhost'].includes(url.hostname))throw Error('Local test server required');

for(const width of [390,1440])test('Clock chapter follows the selected city and actual local-time changes at '+width,async t=>{
 const browser=await chromium.launch();
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce',timezoneId:'America/New_York'});
 await page.clock.install({time:new Date('2026-03-20T09:08:00Z')});
 await page.route('**/*',route=>new URL(route.request().url()).origin===url.origin?route.continue():route.abort());
 await page.goto(base+'/travel-essentials/world-clock');
 const scene=page.locator('.ww-solar-observatory');
 const verify=async (phase,minute)=>{
  await page.waitForFunction(({phase,minute})=>{const stage=document.querySelector('.ww-solar-observatory');const time=stage?.querySelector('.ww-solar-time')?.textContent?.split(':').map(Number);return stage?.dataset.clockPhase===phase&&time?.[0]*60+time?.[1]===minute;},{phase,minute});
  assert.equal(await scene.evaluate(stage=>stage.getAnimations({subtree:true}).length),0,'Reduced motion keeps the chapter still');
 };
 const board=page.getByRole('region',{name:'My city clocks'});
 await board.getByRole('button',{name:'Tokyo',exact:true}).click();
 await verify('dusk',1088);
 await board.getByRole('button',{name:'London',exact:true}).click();
 await verify('day',548);
 await board.getByRole('button',{name:'Tokyo',exact:true}).click();
 await page.clock.setSystemTime(new Date('2026-03-20T15:00:00Z'));
 await page.clock.runFor(1100);
 await verify('night',0);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(process.env.CLOCK_ATMOSPHERE_SCREENSHOTS)await page.screenshot({path:process.env.CLOCK_ATMOSPHERE_SCREENSHOTS+'/clock-night-'+width+'.png'});
});

// A solid-pixel texture is sufficient for the actual 3D stage. Slow or absent
// external artwork must not hide the reduced-motion regression in the fallback.
test('3D clock stage honours reduced motion and retains normal preference transitions',async t=>{
 const browser=await chromium.launch();
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:900},reducedMotion:'reduce',timezoneId:'America/New_York'});
 await page.clock.install({time:new Date('2026-03-20T09:08:00Z')});
 const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j3lQAAAAASUVORK5CYII=','base64');
 await page.route('**/*',route=>{
  const target=new URL(route.request().url());
  if(target.origin!==url.origin)return route.abort();
  if(target.pathname.startsWith('/earth-textures/v1/earth/')&&target.pathname.endsWith('.webp'))
   return route.fulfill({contentType:'image/png',body:pixel});
  return route.continue();
 });
 await page.goto(base+'/travel-essentials/world-clock');
 const viewport=page.locator('.ww-globe-viewport');
 // This extra check requires actual WebGL. The original chapter tests still
 // verify reduced motion and city/time changes on a 2D fallback device.
 const capability=await page.evaluate(()=>{try{const ctx=document.createElement('canvas').getContext('webgl2');if(!ctx)return false;ctx.getExtension('WEBGL_lose_context')?.loseContext();return true;}catch{return false;}});
 if(!capability){t.skip('WebGL2 unavailable; original fallback checks still run');return;}
 const stage=viewport.locator('.ww-globe-stage');
 await stage.waitFor({state:'attached'});
 const board=page.getByRole('region',{name:'My city clocks'});
 await board.getByRole('button',{name:'Tokyo',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('.ww-solar-observatory')?.dataset.clockPhase==='dusk');
 assert.equal(await stage.evaluate(el=>getComputedStyle(el).transitionProperty),'none');
 assert.equal(await page.locator('.ww-solar-observatory').evaluate(el=>el.getAnimations({subtree:true}).length),0);
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('.ww-globe-stage')).transitionDuration==='0.35s');
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('.ww-globe-stage')).transitionProperty==='none');
 await board.getByRole('button',{name:'London',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('.ww-solar-observatory')?.dataset.clockPhase==='day');
 assert.equal(await page.locator('.ww-solar-observatory').evaluate(el=>el.getAnimations({subtree:true}).length),0);
});
