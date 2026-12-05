const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const screenshots=path.resolve('test-reports/screenshots');
fs.mkdirSync(screenshots,{recursive:true});
const capture=(page,name)=>page.screenshot({path:path.join(screenshots,name+'.png'),fullPage:true,animations:'disabled'});
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');
const gif=Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64');
const forecast={timezone:'Australia/Melbourne',current:{time:'2026-12-06T09:00',temperature_2m:19,apparent_temperature:18,relative_humidity_2m:60,weather_code:61,wind_speed_10m:20,is_day:1},daily:{time:['2026-12-06','2026-12-07'],temperature_2m_max:[22,25],temperature_2m_min:[14,16],precipitation_probability_max:[80,10],weather_code:[61,0]}};
async function withPage(fn,{denied=false,mobile=false,providerDown=false}={}){
 const browser=await chromium.launch({headless:true});
 try{
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},geolocation:{latitude:-37.81,longitude:144.96},permissions:denied?[]:['geolocation']});
  if(denied)await context.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:(_success,error)=>error({code:1})}}));
  const page=await context.newPage();page.setDefaultTimeout(12000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.pathname==='/api/travel-agent'){assert.equal(route.request().method(),'POST');return route.fulfill({json:{answer:'Pack a rain jacket for the test forecast.',trace:['get_packing_tips']}});}
   if(u.origin===new URL(base).origin)return route.continue();
   if(u.hostname==='api.open-meteo.com')return route.fulfill({json:forecast});
   if(u.hostname==='geocoding-api.open-meteo.com')return route.fulfill({json:{results:[{name:'Rome',country:'Italy',latitude:41.9,longitude:12.5,timezone:'Europe/Rome'}]}});
   if(u.hostname==='overpass.private.coffee'&&providerDown)return route.fulfill({status:503,body:'Unavailable'});
   if(u.hostname==='data.melbourne.vic.gov.au')return route.fulfill({json:{results:[{trading_name:'Census QA Cafe',business_address:'QA Street',latitude:-37.812,longitude:144.963}]}});
   if(u.hostname==='overpass.private.coffee')return route.fulfill({json:{elements:[{type:'node',id:1,lat:-37.811,lon:144.961,tags:{name:'QA Cafe',amenity:'cafe'}},{type:'node',id:2,lat:-37.812,lon:144.962,tags:{name:'QA Restaurant',amenity:'restaurant'}}]}});
   if(u.hostname==='tile.openstreetmap.org')return route.fulfill({body:gif,contentType:'image/gif'});
   return route.abort();
  });
  await fn(page,errors);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
}
test('BR-01 guest home, navigation and public travel pages',async()=>withPage(async page=>{await page.goto(base);await page.getByRole('heading',{name:'Go a little further.'}).waitFor();await capture(page,'01-home');await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Weather',exact:true}).click();await page.getByRole('heading',{name:'Chase the sunshine.'}).waitFor();await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'World clock',exact:true}).click();await page.getByRole('heading',{name:'While you were sleeping.'}).waitFor();}));
test('BR-02 granted location, places search, map markers and empty rating filter',async()=>withPage(async page=>{await page.goto(base+'/maps');await page.getByText(/Location found/).waitFor();await page.getByRole('button',{name:'QA Cafe',exact:true}).waitFor();assert.ok(await page.locator('.leaflet-overlay-pane path').count()>=2);await capture(page,'03-explore-fixture');await page.getByRole('button',{name:'QA Cafe',exact:true}).click();await page.getByLabel('Rating',{exact:true}).selectOption('4');await page.getByText('No places match the selected area and rating.').waitFor();assert.equal(await page.getByRole('button',{name:'QA Cafe',exact:true}).count(),0);}));
test('BR-03 denied location still supports manual city search',async()=>withPage(async page=>{await page.goto(base+'/maps');await page.getByText(/Location permission denied/).waitFor();await page.getByLabel('City or coordinates').fill('Rome');await page.getByRole('button',{name:'Search',exact:true}).click();await page.getByText(/Map area: Rome, Italy/).waitFor();await page.getByRole('button',{name:'QA Cafe',exact:true}).waitFor();},{denied:true}));
test('BR-04 weather forecast and AI conversation render with mocked providers',async()=>withPage(async page=>{await page.goto(base+'/weather');await page.getByText('Rain or showers',{exact:true}).first().waitFor();await page.getByRole('heading',{name:'Your next 7 days'}).waitFor();await page.getByRole('button',{name:'What should I pack today?'}).click();await page.getByText('Pack a rain jacket for the test forecast.').waitFor();await page.getByText('Tools used: get_packing_tips').waitFor();await capture(page,'02-weather-ai-fixture');}));
test('BR-05 world clock updates every second and responds to selection',async()=>withPage(async page=>{await page.goto(base+'/time');await page.getByRole('heading',{name:'While you were sleeping.'}).waitFor();const local=page.locator('.ww-local strong');const initial=await local.textContent();await page.waitForTimeout(1250);assert.notEqual(await local.textContent(),initial);await page.locator('.ww-city').filter({hasText:'Tokyo'}).click();await page.locator('.ww-city-spotlight').getByRole('heading',{name:'Tokyo'}).waitFor();assert.equal(await page.locator('.ww-city').count(),16);await capture(page,'04-world-clock');}));
test('BR-06 protected profile and unconfigured login do not fake authentication',async()=>withPage(async page=>{await page.goto(base+'/profile');await page.waitForURL('**/Login');await page.getByText(/Account services are not configured/).waitFor();assert.equal(await page.getByRole('button',{name:'Sign in',exact:true}).isDisabled(),true);}));
test('BR-07 mobile home, clock, weather and map stay within viewport',async()=>withPage(async page=>{for(const path of ['/','/time','/weather','/maps']){await page.goto(base+path);await page.locator('main').waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,path);}}, {mobile:true}));

test('BR-08 personal city clock can add, set home, reload and remove with weather',async()=>withPage(async page=>{await page.goto(base+'/time');const board=page.getByRole('region',{name:'My city clocks'});await board.getByText(/19°C · Rain or showers/).first().waitFor();await page.getByLabel('Find a clock city').fill('Rome');await page.getByRole('button',{name:'Find city'}).click();await page.getByRole('button',{name:'Add favorite'}).click();await board.getByRole('button',{name:'Remove Rome, Italy'}).waitFor();await page.reload();await board.getByRole('button',{name:'Remove Rome, Italy'}).waitFor();await page.getByLabel('Find a clock city').fill('Rome');await page.getByRole('button',{name:'Find city'}).click();await page.getByRole('button',{name:'Set as home'}).click();await board.locator('.ww-saved-home').getByRole('button',{name:'Rome, Italy'}).waitFor();assert.equal(await board.getByRole('button',{name:'Remove Rome, Italy'}).count(),0);await board.getByRole('button',{name:'Remove London'}).click();assert.equal(await board.getByRole('button',{name:'Remove London'}).count(),0);await capture(page,'05-personal-city-clocks');}));

test('BR-09 automatic nearby search falls back to labelled census data on live service failure',async()=>withPage(async page=>{await page.goto(base+'/maps');await page.getByRole('button',{name:'Census QA Cafe',exact:true}).waitFor();await page.getByText(/Showing official City of Melbourne 2024 census records/).waitFor();await page.getByRole('link',{name:'See more on Google Maps'}).waitFor();},{providerDown:true}));
