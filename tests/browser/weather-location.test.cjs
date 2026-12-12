const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');
const forecast={timezone:'Asia/Tokyo',current:{time:'2026-12-06T09:00',temperature_2m:19,apparent_temperature:18,relative_humidity_2m:60,weather_code:61,wind_speed_10m:20,is_day:1},daily:{time:['2026-12-06'],temperature_2m_max:[22],temperature_2m_min:[14],precipitation_probability_max:[80],weather_code:[61]}};
async function openWeather(t,{localCityStatus=200,delayCityName=false,degradedCity=false}={}){
 const browser=await chromium.launch();
 t.after(()=>browser.close());
 const page=await browser.newPage();
 page.setDefaultTimeout(12000);
 const coordinates=[],lookup=[],cityRequests=[];
 let finishCityName;
 const holdCityName=new Promise(resolve=>{finishCityName=resolve;});
 await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:(ok,fail)=>{
  window.testGeoRequests=(window.testGeoRequests||0)+1;
  window.testWeatherGeo={allow:()=>ok({coords:{latitude:35.6812,longitude:139.7671}}),deny:()=>fail({code:1})};
 }}}));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='api.open-meteo.com'){
   coordinates.push([url.searchParams.get('latitude'),url.searchParams.get('longitude')]);
   return route.fulfill({json:forecast});
  }
  if(url.pathname==='/api/city-guide'){
   cityRequests.push([url.searchParams.get('lat'),url.searchParams.get('lng')]);
   const reply=()=>route.fulfill({status:localCityStatus,json:degradedCity?{city:null,degraded:true}:localCityStatus===200?{city:{name:'Tokyo',lat:35.68,lng:139.77,country:'JP',zone:'Asia/Tokyo'}}:{message:'Unavailable'}});
   return delayCityName?holdCityName.then(reply).catch(()=>{}):reply();
  }
  if(url.pathname==='/api/trip-location'){
   lookup.push(url.pathname);
   return route.fulfill({status:503,json:{message:'Unexpected location lookup'}});
  }
  return url.origin===new URL(base).origin?route.continue():route.abort();
 });
 await page.goto(base+'/weather');
 await page.getByText('Finding your location…',{exact:true}).waitFor();
 return {page,coordinates,lookup,cityRequests,finishCityName};
}
test('Weather waits for permission and only loads the granted location',async t=>{
 const {page,coordinates,cityRequests}=await openWeather(t);
 assert.deepEqual(coordinates,[]);
 assert.deepEqual(cityRequests,[]);
 await page.evaluate(()=>window.testWeatherGeo.allow());
 await page.getByRole('heading',{name:'Tokyo',exact:true}).waitFor();
 await page.getByRole('heading',{name:'Your next 7 days'}).waitFor();
 assert.deepEqual(coordinates,[['35.68','139.77']]);
 assert.deepEqual(cityRequests,[['35.68','139.77']]);
});
test('Weather does not guess a city from a denied location and supports manual search',async t=>{
 const {page,coordinates,lookup,cityRequests}=await openWeather(t);
 await page.evaluate(()=>window.testWeatherGeo.deny());
 await page.getByText('Location unavailable. Search for a city instead.',{exact:true}).waitFor();
 const locate=page.getByRole('button',{name:'Use my location'});
 await locate.click();
 await page.waitForFunction(()=>window.testGeoRequests===2);
 await page.evaluate(()=>window.testWeatherGeo.deny());
 await page.getByText('Location unavailable. Search for a city instead.',{exact:true}).waitFor();
 assert.deepEqual(coordinates,[]);
 assert.deepEqual(lookup,[]);
 assert.deepEqual(cityRequests,[]);
 await page.getByRole('button',{name:'Search for a city',exact:true}).click();
 assert.equal(await page.getByLabel('City or coordinates').evaluate(input=>input===document.activeElement),true);
 await page.getByLabel('City or coordinates').fill('Paris');
 await page.getByRole('button',{name:'Search',exact:true}).click();
 await page.getByRole('heading',{name:'Paris, France',exact:true}).waitFor();
 await page.getByRole('heading',{name:'Your next 7 days'}).waitFor();
 assert.deepEqual(coordinates,[['48.8566','2.3522']]);
});
test('Weather keeps the city manually selected before the first location response',async t=>{
 const {page,coordinates}=await openWeather(t);
 await page.getByLabel('City or coordinates').fill('Paris');
 await page.getByRole('button',{name:'Search',exact:true}).click();
 const city=page.getByRole('heading',{name:'Paris, France',exact:true});
 await city.waitFor();
 await page.evaluate(()=>window.testWeatherGeo.allow());
 await page.getByRole('heading',{name:'Your next 7 days'}).waitFor();
 assert.equal(await city.isVisible(),true);
 assert.deepEqual(coordinates,[['48.8566','2.3522']]);
});

test('Weather remains usable when city naming is unavailable',async t=>{
 const {page,coordinates}=await openWeather(t,{localCityStatus:503});
 await page.evaluate(()=>window.testWeatherGeo.allow());
 await page.getByRole('heading',{name:'Nearby forecast',exact:true}).waitFor();
 await page.getByRole('heading',{name:'Your next 7 days'}).waitFor();
 assert.deepEqual(coordinates,[['35.68','139.77']]);
});
test('Weather local city name cannot overwrite a manual destination while naming is pending',async t=>{
 const {page,coordinates,finishCityName}=await openWeather(t,{delayCityName:true});
 await page.evaluate(()=>window.testWeatherGeo.allow());
 await page.getByRole('heading',{name:'Nearby forecast',exact:true}).waitFor();
 await page.getByRole('heading',{name:'Your next 7 days'}).waitFor();
 await page.getByLabel('City or coordinates').fill('Paris');
 await page.getByRole('button',{name:'Search',exact:true}).click();
 const paris=page.getByRole('heading',{name:'Paris, France',exact:true});
 await paris.waitFor(); finishCityName();
 await page.getByRole('heading',{name:'Your next 7 days'}).waitFor();
 assert.equal(await paris.isVisible(),true);
 assert.deepEqual(coordinates,[['35.68','139.77'],['48.8566','2.3522']]);
});

test('a degraded location response keeps coordinate weather and manual city selection usable',async t=>{
 const {page,coordinates}=await openWeather(t,{degradedCity:true});
 await page.evaluate(()=>window.testWeatherGeo.allow());
 await page.getByRole('heading',{name:'Nearby forecast',exact:true}).waitFor();
 await page.getByRole('heading',{name:'Your next 7 days'}).waitFor();
 await page.getByLabel('City or coordinates').fill('Paris');
 await page.getByRole('button',{name:'Search',exact:true}).click();
 await page.getByRole('heading',{name:'Paris, France',exact:true}).waitFor();
 await page.getByRole('heading',{name:'Your next 7 days'}).waitFor();
 assert.deepEqual(coordinates,[['35.68','139.77'],['48.8566','2.3522']]);
});
