// Explicit real-WebGL lifecycle witness. Requires existing NASA WebPs from
// Firebase in WORLD_GLOBE_TEXTURES. No external services are invoked.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {join}=require('node:path');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
if(!['127.0.0.1','localhost'].includes(base.hostname))throw Error('Loopback only.');
const textures=process.env.WORLD_GLOBE_TEXTURES;
test('repeated World Clock visits dispose WebGL ownership and idle rendering is demand-driven',{skip:!textures},async t=>{
 const browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--js-flags=--expose-gc']});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
 await page.addInitScript(()=>{
  const original=HTMLCanvasElement.prototype.getContext;
  const seen=new WeakSet();
  const counters=window.globeLifecycle={created:0,lost:0,textureCreated:0,textureDeleted:0,bufferCreated:0,bufferDeleted:0,programCreated:0,programDeleted:0,draws:0};
  HTMLCanvasElement.prototype.getContext=function(type,opts){
   const ctx=original.call(this,type,opts?{...opts,failIfMajorPerformanceCaveat:false}:opts);
   if(ctx&&type.startsWith('webgl')&&!seen.has(ctx)){
    seen.add(ctx);
    // Capability probes request a context on a detached canvas. They are
    // released immediately and should not be counted as scene ownership.
    if(this.isConnected){
     counters.created++;
     const extension=ctx.getExtension.bind(ctx);
     ctx.getExtension=function(name){
      const ext=extension(name);
      if(name==='WEBGL_lose_context'&&ext&&!ext.__tracked){
       const lose=ext.loseContext.bind(ext);
       ext.loseContext=()=>{counters.lost++;lose();};ext.__tracked=true;
      }
      return ext;
     };
     for(const [name,key] of Object.entries({createTexture:'textureCreated',deleteTexture:'textureDeleted',createBuffer:'bufferCreated',deleteBuffer:'bufferDeleted',createProgram:'programCreated',deleteProgram:'programDeleted',drawElements:'draws',drawArrays:'draws'})){
      const method=ctx[name].bind(ctx);ctx[name]=(...args)=>{counters[key]++;return method(...args);};
     }
    }
   }
   return ctx;
  };
 });
 const globeScripts=[];
 page.on('request',r=>{if(/WorldGlobe\.[a-f0-9]+\.chunk\.js/.test(r.url()))globeScripts.push(r.url());});
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if((u.hostname==='wanderwhiz-assets.web.app'||u.origin===base.origin&&u.pathname.startsWith('/earth-textures/v1/'))&&/\/earth\/(day|night)\.webp$/.test(u.pathname))
   return route.fulfill({path:join(textures,u.pathname.split('/').pop()),contentType:'image/webp',headers:{'access-control-allow-origin':'*'}});
  return u.origin===base.origin?route.continue():route.abort();
 });
 await page.goto(new URL('/',base).href);
 assert.equal(globeScripts.length,0);
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Travel Essentials'}).click();
 const nav=page.getByRole('navigation',{name:'Travel Essentials tools'});
 await nav.getByRole('link',{name:'Weather',exact:true}).waitFor();assert.equal(globeScripts.length,0);
 await nav.getByRole('link',{name:'Currency',exact:true}).click();assert.equal(globeScripts.length,0);
 const session=await page.context().newCDPSession(page);
 const samples=[];
 const read=()=>page.evaluate(()=>({...window.globeLifecycle}));
 for(let i=0;i<5;i++){
   await nav.getByRole('link',{name:'World Clock',exact:true}).click();
   await page.evaluate(()=>window.scrollTo(0,0));
   await page.locator('[data-globe="3d"]').waitFor({timeout:45000});
   await page.getByRole('navigation',{name:'Quick world clocks'}).getByRole('button',{name:'London',exact:true}).click();
   await page.waitForTimeout(1800);
   if(i===0){
    const idle1=await read();await page.waitForTimeout(800);const idle2=await read();
    assert.ok(idle2.draws-idle1.draws<=24,JSON.stringify({idle1,idle2}));t.diagnostic('idle draw calls over 800ms: '+(idle2.draws-idle1.draws)); // not continuous 60fps draws when selected/idle
    await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));await page.waitForTimeout(400);
    const offscreen=await page.locator('.ww-globe-stage').evaluate(e=>e.getBoundingClientRect().bottom<=0);
    if(!offscreen){await page.evaluate(()=>{const spacer=document.createElement('div');spacer.style.height='100vh';spacer.setAttribute('data-lifecycle-spacer','');document.body.append(spacer);window.scrollTo(0,document.documentElement.scrollHeight);});await page.waitForTimeout(400);}
    assert.ok(await page.locator('.ww-globe-stage').evaluate(e=>e.getBoundingClientRect().bottom<=0));
    const hidden1=await read();await page.waitForTimeout(800);const hidden2=await read();
    assert.ok(hidden2.draws-hidden1.draws<=4,JSON.stringify({hidden1,hidden2}));t.diagnostic('offscreen draw calls over 800ms: '+(hidden2.draws-hidden1.draws));
   }
   await nav.getByRole('link',{name:'Weather',exact:true}).click();
   await page.locator('.ww-globe-stage canvas').waitFor({state:'detached'});
   await page.waitForTimeout(800); // R3F performs deferred renderer cleanup.
   await session.send('HeapProfiler.collectGarbage');
   const heap=await session.send('Runtime.getHeapUsage');
   const counts=await read();samples.push({cycle:i+1,heap:heap.usedSize,...counts});
   assert.equal(counts.created,counts.lost,JSON.stringify(counts));
 }
 assert.ok(globeScripts.length>=1,'3D bundle loaded on World Clock');
 const last=samples.at(-1);
 assert.ok(last.created>=5&&last.textureDeleted>=10&&last.bufferDeleted>=5&&last.programDeleted>=5,JSON.stringify(samples));
 // Heap is an observational browser metric, not GPU VRAM; allow one-time
 // lazy-module/JIT caches and require no persistent large per-visit growth.
 assert.ok(last.heap-samples[0].heap<12*1024*1024,JSON.stringify(samples));
 t.diagnostic(JSON.stringify(samples));
});

test('leaving World Clock while textures are in flight never mounts a late canvas',{skip:!textures},async t=>{
 const browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 await page.addInitScript(()=>{
  const original=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(type,opts){return original.call(this,type,opts?{...opts,failIfMajorPerformanceCaveat:false}:opts);};
 });
 const parked=[];
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if((u.hostname==='wanderwhiz-assets.web.app'||u.origin===base.origin&&u.pathname.startsWith('/earth-textures/v1/'))&&/\/earth\/(day|night)\.webp$/.test(u.pathname)){
   if(u.origin===base.origin&&u.pathname.startsWith('/earth-textures/v1/'))parked.push({route,u});
   else return route.fulfill({path:join(textures,u.pathname.split('/').pop()),contentType:'image/webp',headers:{'access-control-allow-origin':'*'}});
   return;
  }
  return u.origin===base.origin?route.continue():route.abort();
 });
 await page.goto(new URL('/time',base).href,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelector('.ww-globe-stage')!==null);
 // Park the same-origin TextureLoader request, not the 2D map imagery.
 for(let i=0;i<50&&!parked.length;i++)await page.waitForTimeout(50);
 assert.ok(parked.length>0);assert.equal(await page.locator('.ww-globe-stage canvas').count(),0);
 await page.getByRole('navigation',{name:'Travel Essentials tools'}).getByRole('link',{name:'Weather',exact:true}).click();
 await Promise.allSettled(parked.map(({route,u})=>route.fulfill({path:join(textures,u.pathname.split('/').pop()),contentType:'image/webp',headers:{'access-control-allow-origin':'*'}})));
 await page.waitForTimeout(800);
 assert.equal(await page.locator('.ww-globe-stage canvas').count(),0);
 assert.equal(await page.locator('[data-globe]').count(),0);
});
