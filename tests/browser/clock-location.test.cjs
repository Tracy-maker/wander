const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');

for(const [timezoneId,localTime] of [['Australia/Sydney','11:00:00'],['America/Phoenix','17:00:00']]){
 test('World clock uses the device time without inventing a city in '+timezoneId,async()=>{
  const browser=await chromium.launch();
  try{
   const page=await browser.newPage({timezoneId});
   const forecasts=[];
   await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/v1/forecast'){
     forecasts.push(url.searchParams.get('latitude'));
     return route.abort();
    }
    return url.origin===new URL(base).origin?route.continue():route.abort();
   });
   await page.clock.setFixedTime(new Date('2026-12-06T00:00:00Z'));
   await page.goto(base+'/time');
   const board=page.getByRole('region',{name:'My city clocks'});
   const local=board.getByRole('article',{name:'Device local time'});
   await local.waitFor();
   assert.equal(await local.locator('strong').textContent(),localTime);
   assert.equal(await page.locator('.ww-local strong').textContent(),localTime);
   assert.equal(await board.getByRole('button',{name:'Melbourne',exact:true}).count(),0);
   assert.equal(await board.getByRole('button',{name:'Sydney',exact:true}).count(),0);
   assert.ok(!forecasts.some(lat=>['-37.8136','-33.8688'].includes(lat)));
   await page.getByLabel('Find a clock city').fill('Sydney');
   await page.getByRole('button',{name:'Find city'}).click();
   await page.getByRole('button',{name:'Set as home'}).click();
   await board.locator('.ww-saved-home').getByRole('button',{name:'Sydney',exact:true}).waitFor();
   await page.reload();
   await board.locator('.ww-saved-home').getByRole('button',{name:'Sydney',exact:true}).waitFor();
   await board.getByRole('button',{name:'Use local time'}).click();
   await local.waitFor();
   await page.reload();
   await local.waitFor();
   assert.equal(await local.locator('strong').textContent(),localTime);
   await board.getByRole('button',{name:'Remove Tokyo'}).waitFor();
  }finally{await browser.close();}
 });
}

for(const [width,mode] of [[1280,'success'],[390,'success'],[390,'offline'],[390,'denied'],[1280,'late'],[390,'refresh-denied'],[1280,'silent']]){
 test('World Clock location stays explicit and usable at '+width+'px ('+mode+')',async()=>{
  const browser=await chromium.launch();
  try{
   const page=await browser.newPage({timezoneId:'America/Phoenix',viewport:{width,height:900}});
   await page.addInitScript(mode=>{
    window.clockGeoCalls=0;
    Object.defineProperty(navigator,'geolocation',{configurable:true,value:{
     getCurrentPosition(ok,fail){
      window.clockGeoCalls++;
      const point={coords:{latitude:-37.8136,longitude:144.9631}};
      if(mode==='denied'||(mode==='refresh-denied'&&window.clockGeoCalls>1))fail({code:1});
      else if(mode==='silent')return;
      else if(mode==='late')window.resolveClockGeo=()=>ok(point);
      else ok(point);
     }
    }});
   },mode);
   const lookups=[];
   await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/api/city-guide'&&url.searchParams.get('mode')==='local'){
     lookups.push([url.searchParams.get('lat'),url.searchParams.get('lng')]);
     if(mode==='offline')return route.fulfill({status:503,json:{}});
     return route.fulfill({json:{city:{name:'Melbourne',lat:-37.81,lng:144.96,zone:'Australia/Melbourne',country:'AU'}}});
    }
    return url.origin===new URL(base).origin?route.continue():route.abort();
   });
   if(mode==='silent')await page.clock.install({time:new Date('2026-12-06T00:00:00Z')});
   else await page.clock.setFixedTime(new Date('2026-12-06T00:00:00Z'));
   await page.goto(base+'/time');
   const board=page.getByRole('region',{name:'My city clocks'});
   const local=board.getByRole('article',{name:'Device local time'});
   await local.getByText('Local time',{exact:true}).waitFor();
   assert.equal(await local.getByText('This device',{exact:true}).count(),0);
   assert.equal(await local.locator('strong').textContent(),'17:00:00');
   assert.equal(await page.evaluate(()=>window.clockGeoCalls),0);
   assert.deepEqual(lookups,[]);
   await local.getByRole('button',{name:'Use my location'}).click();
   if(mode==='late'){
    await local.getByRole('status').getByText('Finding your city…').waitFor();
    assert.equal(await local.locator('strong').textContent(),'17:00:00');
    await page.getByLabel('Find a clock city').fill('Sydney');
    await page.getByRole('button',{name:'Find city'}).click();
    await page.getByRole('button',{name:'Set as home'}).click();
    const home=board.locator('.ww-saved-home');
    await home.getByRole('button',{name:'Sydney',exact:true}).waitFor();
    await page.evaluate(()=>window.resolveClockGeo());
    assert.equal(await home.getByText('Melbourne',{exact:true}).count(),0);
    assert.equal(await page.locator('.ww-local strong').textContent(),'17:00:00');
    assert.deepEqual(lookups,[]);
   }else if(mode==='silent'){
    await local.getByRole('status').getByText('Finding your city…').waitFor();
    await page.clock.runFor(14500);
    await local.getByRole('status').getByText(/Couldn’t get your location/).waitFor();
    assert.match(await local.locator('strong').textContent(),/^17:00:1\d$/);
    assert.equal(await local.getByRole('button',{name:'Use my location'}).isEnabled(),true);
    assert.deepEqual(lookups,[]);
   }else if(mode==='success'||mode==='refresh-denied'){
    await local.getByText('Melbourne',{exact:true}).waitFor();
    assert.deepEqual(lookups,[['-37.81','144.96']]);
    assert.equal(await local.locator('strong').textContent(),'11:00:00');
    await page.locator('.ww-local').getByText('Melbourne local time').waitFor();
    assert.equal(await page.locator('.ww-local strong').textContent(),'11:00:00');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.clock.preferences.v1')).home),null);
    if(mode==='refresh-denied'){
     await local.getByRole('button',{name:'Update location'}).click();
     await local.getByRole('status').getByText('Couldn’t update your city. Still showing Melbourne.').waitFor();
     assert.equal(await local.getByText('Melbourne',{exact:true}).count(),1);
     assert.equal(await local.locator('strong').textContent(),'11:00:00');
    }
   }else{
    await local.getByRole('status').getByText(mode==='denied'?/Location is off/:/Couldn’t find your city/).waitFor();
    assert.equal(await local.locator('strong').textContent(),'17:00:00');
    assert.equal(await local.getByText('Melbourne',{exact:true}).count(),0);
    if(mode==='denied')assert.deepEqual(lookups,[]);
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  } finally {await browser.close();}
 });
}

test('pre-authorized World Clock identifies the city automatically without replacing a chosen home',async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage({
   timezoneId:'America/Phoenix',
   permissions:['geolocation'],
   geolocation:{latitude:-37.8136,longitude:144.9631}
  });
  let lookups=0;
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.pathname==='/api/city-guide'&&url.searchParams.get('mode')==='local'){
    lookups++;
    return route.fulfill({json:{city:{name:'Melbourne',lat:-37.81,lng:144.96,zone:'Australia/Melbourne',country:'AU'}}});
   }
   return url.origin===new URL(base).origin?route.continue():route.abort();
  });
  await page.goto(base+'/time');
  await page.getByRole('article',{name:'Device local time'}).getByText('Melbourne',{exact:true}).waitFor();
  assert.equal(lookups,1);
  await page.getByLabel('Find a clock city').fill('Sydney');
  await page.getByRole('button',{name:'Find city'}).click();
  await page.getByRole('button',{name:'Set as home'}).click();
  await page.reload();
  await page.locator('.ww-saved-home').getByRole('button',{name:'Sydney',exact:true}).waitFor();
  assert.equal(lookups,1);
 }finally{await browser.close();}
});
