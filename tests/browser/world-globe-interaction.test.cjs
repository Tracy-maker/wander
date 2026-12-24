// Optional real-image, real-WebGL witness. Requires the two existing licensed
// Firebase day.webp/night.webp bytes in WORLD_GLOBE_TEXTURES (no repository media).
// CI's standard fallback test does not use a GPU, external quota or secret.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {join}=require('node:path');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
if(!['127.0.0.1','localhost'].includes(base.hostname))throw Error('Loopback only.');
const textures=process.env.WORLD_GLOBE_TEXTURES;
test('real Earth canvas, mouse/touch navigation, 2D fallback and live UTC selection',{skip:!textures},async t=>{
 for(const width of [1440,834,390]){
  const browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});t.after(()=>browser.close());
  const mobile=width<=834;
  for(const mode of ['before','after']){
   const page=await browser.newPage({viewport:{width,height:width===390?844:900},deviceScaleFactor:1,hasTouch:mobile,isMobile:mobile,reducedMotion:mode==='before'?'reduce':'no-preference'});
   await page.clock.setFixedTime(new Date('2026-06-21T12:00:00Z'));
   // Software WebGL is permitted for this functional witness, not for runtime
   // capability gating in production. Rendering remains genuine WebGL.
   await page.addInitScript(before=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,opts){return before&&type.startsWith('webgl')?null:original.call(this,type,opts?{...opts,failIfMajorPerformanceCaveat:false}:opts);};},mode==='before');
   const providerRequests=[];
   page.on('request',request=>{const u=new URL(request.url());if(/geoapify|geocoding-api|open-meteo/.test(u.hostname)||u.pathname.startsWith('/api/city-guide'))providerRequests.push(u.href);});
   await page.route('**/*',route=>{
    const u=new URL(route.request().url());
    if((u.hostname==='wanderwhiz-assets.web.app'||u.origin===base.origin&&u.pathname.startsWith('/earth-textures/v1/'))&&/\/earth\/(day|night)\.webp$/.test(u.pathname))
      return route.fulfill({path:join(textures,u.pathname.split('/').pop()),contentType:'image/webp',headers:{'access-control-allow-origin':'*'}});
    return u.origin===base.origin?route.continue():route.abort();
   });
   await page.goto(new URL('/time',base).href);
   await page.locator('[data-globe="'+(mode==='before'?'2d':'3d')+'"]').waitFor({timeout:45000});
   const quick=page.getByRole('navigation',{name:'Quick world clocks'});
   await quick.getByRole('button',{name:'London',exact:true}).click();await page.waitForTimeout(1300);
   assert.equal(await page.locator('.ww-solar-time').innerText(),'13:00:00');
   assert.equal(await page.locator('.ww-solar-observatory').getAttribute('data-clock-tone'),'day');
   const dayBackground=await page.locator('.ww-solar-observatory').evaluate(e=>getComputedStyle(e).backgroundColor);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   const capture=async(name,stage=page.locator('.ww-solar-observatory'))=>{if(process.env.WORLD_GLOBE_SCREENSHOTS)await stage.screenshot({path:join(process.env.WORLD_GLOBE_SCREENSHOTS,name+'.png')});};
   if(process.env.WORLD_GLOBE_SCREENSHOTS){await page.evaluate(()=>window.scrollTo(0,0));await page.waitForTimeout(250);await page.screenshot({path:join(process.env.WORLD_GLOBE_SCREENSHOTS,'first-screen-'+mode+'-'+width+'.png')});}
   await capture(mode+'-'+width);
   if(mode==='after'){
    const canvas=page.locator('.ww-globe-stage canvas'),stage=page.locator('.ww-globe-stage');
    // Quick city buttons are below the fold. Playwright may scroll the hero
    // under the sticky navigation, and locator.screenshot() may scroll again.
    // Derive input coordinates from the live visible canvas, never a stale box.
    const visiblePoint=async()=>{
     await page.evaluate(()=>window.scrollTo(0,0));
     await page.waitForFunction(()=>window.scrollY<=1);
     const box=await canvas.boundingBox();assert.ok(box);
     for(const [dx,dy] of [[-45,25],[0,60],[45,25],[-60,-40]]){
      const x=box.x+box.width/2+dx,y=box.y+box.height/2+dy;
      const hits=await page.evaluate(({x,y,mobile})=>(mobile?[x-20,x,x+20]:[x]).every(px=>document.elementFromPoint(px,y)?.tagName==='CANVAS'),{x,y,mobile});
      if(hits)return {box,x,y};
     }
     throw Error('No unobstructed visible globe input point');
    };
    const {box,x,y}=await visiblePoint();
    if(!mobile){const grid=await page.locator('.ww-solar-grid').boundingBox();assert.ok(box.width/grid.width>=.74&&box.width/grid.width<=.81,JSON.stringify({box,grid}));assert.ok(box.height<=900*.69);}
    const initialPins=await page.locator('.ww-globe-pin').count();
    const marker=page.getByRole('button',{name:/London 13:00:00/});assert.ok(await marker.isVisible());
    const prev=await marker.boundingBox();assert.ok(prev);
    if(!mobile){
     await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+80,y+35,{steps:8});await page.mouse.up();
    }else{
     const session=await page.context().newCDPSession(page);
     await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
     for(let i=1;i<=5;i++)await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+11*i,y:y+3*i}]});
     await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }
    await page.waitForTimeout(350);
    const next=await marker.boundingBox(),afterDragBox=await canvas.boundingBox();assert.ok(afterDragBox);
    assert.ok(!next||Math.abs((prev.x-box.x)-(next.x-afterDragBox.x))>2||Math.abs((prev.y-box.y)-(next.y-afterDragBox.y))>2,'drag actually changes city projection relative to globe');
    assert.equal(await page.locator('.ww-solar-observatory').getAttribute('data-clock-tone'),'day','camera motion does not change city theme');
    assert.equal(await page.locator('.ww-solar-observatory').evaluate(e=>getComputedStyle(e).backgroundColor),dayBackground);
    const beforeZoom=await stage.screenshot();
    const {x:zoomX,y:zoomY}=await visiblePoint();
    if(!mobile){await page.mouse.move(zoomX,zoomY);for(let i=0;i<5;i++){await page.mouse.wheel(0,-130);await page.waitForTimeout(80);}}
    else{
     const session=await page.context().newCDPSession(page);
     await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:zoomX-20,y:zoomY,id:0},{x:zoomX+20,y:zoomY,id:1}]});
     for(let i=1;i<=5;i++)await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:zoomX-20-i*5,y:zoomY,id:0},{x:zoomX+20+i*5,y:zoomY,id:1}]});
     await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }
    await page.waitForTimeout(350);
    assert.notDeepEqual(await stage.screenshot(),beforeZoom,'zoom changes rendered globe');
    await capture('drag-zoom-'+width,stage);
    await quick.getByRole('button',{name:'Tokyo',exact:true}).click();await visiblePoint();await page.waitForTimeout(1400);
    assert.equal(await page.locator('.ww-solar-time').innerText(),'21:00:00');
    assert.equal(await page.locator('.ww-solar-observatory').getAttribute('data-clock-tone'),'night');
    assert.notEqual(await page.locator('.ww-solar-observatory').evaluate(e=>getComputedStyle(e).backgroundColor),dayBackground);
    await page.waitForFunction(initial=>document.querySelectorAll('.ww-globe-pin').length>initial,initialPins,{timeout:8000});
    assert.ok(await page.locator('.ww-globe-pin').count()>initialPins,'close zoom exposes additional nearby pins');
    await capture('night-'+width);
    const tokyo=page.getByRole('button',{name:/Tokyo 21:00:00/});
    assert.ok(await tokyo.isVisible());await tokyo.click();assert.equal(await tokyo.getAttribute('aria-pressed'),'true');
    const details=page.getByLabel('Globe city details');assert.match(await details.innerText(),/Tokyo[\s\S]*21:00[\s\S]*GMT\+9[\s\S]*Asia\/Tokyo[\s\S]*Night/);
    if(process.env.WORLD_GLOBE_SCREENSHOTS){await page.evaluate(()=>window.scrollTo(0,0));await page.waitForTimeout(250);await page.screenshot({path:join(process.env.WORLD_GLOBE_SCREENSHOTS,'first-screen-night-popup-'+width+'.png')});}
    await capture('city-popup-'+width);
    await page.getByRole('button',{name:'Close city details'}).click();assert.equal(await details.count(),0);
    if(!mobile){
     await quick.getByRole('button',{name:'London',exact:true}).click();await visiblePoint();await page.waitForTimeout(1400);
     const previousProviderCalls=providerRequests.length;
     await stage.scrollIntoViewIfNeeded();
     const bounds=await canvas.boundingBox();
     const center={x:bounds.width/2,y:bounds.height/2};
     await canvas.click({position:{x:center.x-bounds.height*.27,y:center.y}});
     assert.match(await details.innerText(),/No known city within 350 km/);
     await page.getByRole('button',{name:'Close city details'}).click();
     assert.ok(await page.getByRole('button',{name:'2D map',exact:true}).evaluate(el=>document.activeElement===el),'a canvas inspection without a marker restores focus to the persistent globe control');
     await canvas.click({position:{x:center.x+18,y:center.y+8}});
     assert.match(await details.innerText(),/km nearby/);
     await capture('nearest-city-'+width);
     assert.equal(providerRequests.length,previousProviderCalls,'Earth-point lookup uses the existing built-in city data, not an API');
     await page.getByRole('button',{name:'Close city details'}).click();
    }
    await page.getByRole('button',{name:'2D map',exact:true}).click();
    assert.equal(await page.locator('[data-globe]').getAttribute('data-globe'),'2d');
   }else assert.equal(await page.locator('.ww-world-svg').count(),1);
   await page.close();
  }
  await browser.close();
 }
});
