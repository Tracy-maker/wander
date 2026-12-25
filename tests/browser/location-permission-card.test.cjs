const {test}=require('node:test');
const assert=require('node:assert/strict');
const browsers=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required');
const forecast={timezone:'Australia/Melbourne',current:{time:'2026-12-12T09:00',temperature_2m:19,apparent_temperature:18,relative_humidity_2m:60,weather_code:61,wind_speed_10m:20,is_day:1},daily:{time:['2026-12-12'],temperature_2m_max:[22],temperature_2m_min:[14],precipitation_probability_max:[80],weather_code:[61]}};
for (const engine of (process.env.LOCATION_TEST_BROWSERS||'chromium').split(',')){
 test(engine+' location card works with denied or allowed location on mobile and desktop', async()=>{
  const browser=await browsers[engine].launch();
  try{
   const cases=[390,1280].flatMap(width=>['/weather','/attractions','/currency'].map(path=>({width,path})));
   for(const {width,path} of cases){
    const page=await browser.newPage({viewport:{width,height:840}});
    await page.clock.setFixedTime(new Date('2026-12-11T22:00:00Z'));
    page.setDefaultTimeout(9000);
    await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:(ok,fail)=>{
     if(sessionStorage.allowTestLocation)ok({coords:{latitude:-37.8136,longitude:144.9631}});else fail({code:1});
    }}}));
    await page.route('**/*',route=>{
     const u=new URL(route.request().url());
     if(u.hostname==='api.open-meteo.com')return route.fulfill({json:forecast});
     if(u.hostname==='open.er-api.com')return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{result:'success',base_code:'USD',time_last_update_unix:1797000000,rates:{USD:1,AUD:1.6}}});
     if(u.pathname==='/api/city-guide')return route.fulfill({json:{city:{name:'Melbourne',lat:-37.8136,lng:144.9631,country:'AU',zone:'Australia/Melbourne'}}});
     if(u.pathname==='/api/trip-location')return route.fulfill({json:{country:'AU',currency:'AUD',source:'device location'}});
     if(u.pathname==='/api/discover')return route.fulfill({json:{places:[{id:'qa',name:'Example garden',latitude:-37.8136,longitude:144.9631,kind:'park'}]}});
     return u.origin===new URL(base).origin?route.continue():route.abort();
    });
    await page.goto(base+path);
    const card=page.getByRole('region',{name:'Location is blocked'});
    await card.waitFor();
    await card.getByText('How to allow location').click();
    await card.getByText(/Open this site’s permissions/).waitFor();
    for(const button of await card.getByRole('button').all()){
     const box=await button.boundingBox();
     assert.ok(box && box.x>=0 && box.x+box.width<=width&&box.height>=43);
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
    if(path==='/currency'){
     await card.getByRole('button',{name:'Choose a currency',exact:true}).click();
     await page.getByRole('searchbox',{name:'Search from currencies'}).fill('AUD');
     await page.getByRole('button',{name:/^AUD.*Australian Dollar/}).click();
     await page.getByTestId('currency-total').waitFor();
    }else{
     await card.getByRole('button',{name:'Search for a city'}).click();
     const input=page.getByLabel('City or coordinates');
     assert.ok(await input.evaluate(e=>e===document.activeElement));
     await input.fill('Melbourne');
     await input.press('Enter');
     if(path==='/weather')await page.getByRole('heading',{name:'Your next 7 days'}).waitFor();
     else await page.getByRole('region',{name:'Nearby places'}).waitFor();
    }
    await card.waitFor({state:'hidden'});
    await page.evaluate(()=>sessionStorage.allowTestLocation='yes');
    await page.reload();
    if(path==='/currency')await page.getByRole('button',{name:/^From AUD/}).waitFor();
    else if(path==='/weather')await page.getByRole('heading',{name:'Melbourne',exact:true}).waitFor();
    else await page.getByText(/Map area: Melbourne/).waitFor();
    await card.waitFor({state:'hidden'});
    await page.close();
   }
  }finally{await browser.close();}
 });
}
