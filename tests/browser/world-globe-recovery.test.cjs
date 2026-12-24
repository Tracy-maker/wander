// Real WebGL + NASA textures witness for 3D preference and recovery.
const {test}=require('node:test'),assert=require('node:assert/strict'),{join}=require('node:path');
const {chromium,webkit,devices}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
if(!['127.0.0.1','localhost'].includes(base.hostname))throw Error('Loopback only.');
const textures=process.env.WORLD_GLOBE_TEXTURES;
const engines=[['chromium',chromium]];
if(process.env.WORLD_GLOBE_WEBKIT==='1')engines.push(['webkit',webkit]);
for(const [engine,kind] of engines)for(const mobile of [false,true])test(engine+' '+(mobile?'mobile':'desktop')+' keeps 3D for low memory and reduced motion, and retries real failures',{skip:!textures},async t=>{
 const browser=await kind.launch(engine==='chromium'?{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']}:{});t.after(()=>browser.close());
 const viewport=mobile?{width:390,height:844}:{width:1440,height:900};
 const page=await browser.newPage({...(mobile?devices['iPhone 13']:{}),viewport,deviceScaleFactor:1,reducedMotion:'reduce'});
 await page.clock.setFixedTime(new Date('2026-06-21T12:00:00Z'));
 // Low reported memory is a quality hint, not a WebGL gate. The default
 // route must create real WebGL2 before any recovery scenario is induced.
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'deviceMemory',{configurable:true,get:()=>2});
  window.auditAllowWebGL=true;
  const original=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(type,opts){
   if(type.startsWith('webgl')&&!window.auditAllowWebGL)return null;
   return original.call(this,type,opts);
  };
 });
 let failTextures=false;let delayTextures=false;
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if((u.hostname==='wanderwhiz-assets.web.app'||u.origin===base.origin&&u.pathname.startsWith('/earth-textures/v1/'))&&/\/earth\/(day|night)\.webp$/.test(u.pathname)){
   if(delayTextures&&u.origin===base.origin)await new Promise(resolve=>setTimeout(resolve,700));
   if(failTextures&&u.origin===base.origin)return route.abort();
   return route.fulfill({path:join(textures,u.pathname.split('/').pop()),contentType:'image/webp',headers:{}});
  }
  return u.origin===base.origin?route.continue():route.abort();
 });
 // Use the actual Home -> Travel Essentials -> World Clock route.
 await page.goto(new URL('/',base).href);
 if(mobile&&await page.getByRole('button',{name:'Open navigation',exact:true}).isVisible())await page.getByRole('button',{name:'Open navigation',exact:true}).click();
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Travel Essentials',exact:true}).click();
 await page.getByRole('navigation',{name:'Travel Essentials tools'}).getByRole('link',{name:'World Clock',exact:true}).click();
 const retry=page.getByRole('button',{name:'Retry 3D globe',exact:true});
 // The browser's own WebGL2 implementation, not a spoofed GPU capability.
 const capable=await page.evaluate(()=>{const g=document.createElement('canvas').getContext('webgl2');if(!g)return false;g.getExtension('WEBGL_lose_context')?.loseContext();return true;});
 if(!capable){assert.equal(engine,'webkit');await retry.waitFor();assert.equal(await page.locator('.ww-world-svg').count(),1);await retry.click();await retry.waitFor();t.diagnostic('WebKit runner genuinely lacks WebGL2; retry/2D verified');return;}
 await page.locator('[data-globe="3d"]').waitFor({timeout:45000});
 const quick=page.getByRole('navigation',{name:'Quick world clocks'});
 await quick.getByRole('button',{name:'Tokyo',exact:true}).click();await page.evaluate(()=>window.scrollTo(0,0));await page.waitForFunction(()=>scrollY<=1);await page.waitForTimeout(250);
 assert.equal(await page.locator('.ww-solar-time').textContent(),'21:00:00');
 const canvas=page.locator('.ww-globe-stage canvas');assert.equal(await canvas.count(),1);
 const ratio=await canvas.evaluate(e=>e.width/e.getBoundingClientRect().width);
 assert.ok(ratio<=1.01,'low-memory uses reduced render density: '+ratio);
 const tokyo=page.getByRole('button',{name:/Tokyo 21:00:00/});await tokyo.focus();await page.keyboard.press('Enter');
 assert.match(await page.getByLabel('Globe city details').innerText(),/Tokyo[\s\S]*21:00/);
 const close=page.getByRole('button',{name:'Close city details'});
 const hit=await close.boundingBox();assert.ok(hit.width>=44&&hit.height>=44,'city popup close has a full-sized touch target');
 await close.focus();await page.keyboard.press('Enter');
 await page.getByLabel('Globe city details').waitFor({state:'hidden'});
 assert.ok(await tokyo.evaluate(el=>document.activeElement===el),'closing the popup restores keyboard focus to the opening marker');
 if(process.env.WORLD_GLOBE_SCREENSHOTS){await page.evaluate(()=>window.scrollTo(0,0));await page.waitForTimeout(250);await page.screenshot({path:join(process.env.WORLD_GLOBE_SCREENSHOTS,engine+'-'+(mobile?'phone':'desktop')+'-low-memory.png')});}
 // Force a genuine unavailable-context response on the next attempt.
 await page.getByRole('button',{name:'2D map',exact:true}).click();
 await page.evaluate(()=>{window.auditAllowWebGL=false;});
 await page.getByRole('button',{name:'3D globe',exact:true}).click();
 await retry.waitFor();
 assert.equal(await page.locator('[data-globe]').getAttribute('data-globe'),'2d');
 assert.equal(await page.locator('.ww-world-svg').count(),1);
 assert.equal(await page.locator('[data-globe]').getAttribute('data-globe-status'),'webgl');
 assert.match(await page.getByRole('status').filter({hasText:'3D graphics unavailable'}).innerText(),/hardware acceleration/);
 await page.evaluate(()=>{window.auditAllowWebGL=true;});
 failTextures=true;delayTextures=true;await retry.click();
 await page.getByRole('status').filter({hasText:'Loading 3D globe'}).waitFor();
 await retry.waitFor();
 assert.equal(await page.locator('[data-globe]').getAttribute('data-globe-status'),'texture');
 delayTextures=false;
 failTextures=false;await retry.click();
 await page.locator('[data-globe="3d"]').waitFor({timeout:45000});
 // Genuine context-lost fallback remains recoverable.
 const canLose=await canvas.evaluate(e=>{const x=e.getContext('webgl2')?.getExtension('WEBGL_lose_context');if(!x)return false;x.loseContext();return true;});
 if(canLose){await retry.waitFor();assert.equal(await page.locator('[data-globe]').getAttribute('data-globe-status'),'context');await retry.click();await page.locator('[data-globe="3d"]').waitFor({timeout:45000});}
 await page.getByRole('button',{name:'2D map',exact:true}).click();
 assert.equal(await page.locator('[data-globe]').getAttribute('data-globe'),'2d');
 await page.getByRole('button',{name:'3D globe',exact:true}).click();
 await page.locator('[data-globe="3d"]').waitFor({timeout:45000});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});
