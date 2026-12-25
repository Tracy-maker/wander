const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');
const paris={id:4717560,name:'Paris',admin1:'Texas',country:'United States',country_code:'US',latitude:33.66,longitude:-95.55,timezone:'America/Chicago'};
const france={id:2988507,name:'Paris',admin1:'Île-de-France',country:'France',country_code:'FR',latitude:48.85,longitude:2.35,timezone:'Europe/Paris'};

for(const width of [390,1440])test('qualified city, forecast isolation and optional weather requests at '+width+'px',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce'});
 await page.clock.setFixedTime(new Date('2026-12-23T01:00:00Z'));
 await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(_ok,error){error({code:1});}}}));
 let weatherCalls=0,lookupCalls=0,releaseWeather;
 const weatherGate=new Promise(resolve=>releaseWeather=resolve);
 t.after(()=>releaseWeather());
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='geocoding-api.open-meteo.com'){
   lookupCalls++;
   if(url.searchParams.get('name')==='Paris'){assert.equal(url.searchParams.get('countryCode'),'US');return route.fulfill({json:{results:[france,paris]}});}
   assert.equal(url.searchParams.get('name'),'Melbourne');
   assert.equal(url.searchParams.get('countryCode'),null);
   // A known catalogue city still checks for namesakes; use its local fallback
   // when this isolated provider returns no remote match.
   return route.fulfill({json:{results:[]}});
  }
  if(url.hostname==='api.open-meteo.com'){
   weatherCalls++;
   const isParis=url.searchParams.get('latitude')==='33.66';
   if(isParis)await weatherGate;
   return route.fulfill({json:{timezone:isParis?'America/Chicago':'Australia/Melbourne',current:{time:isParis?'2026-12-22T19:00':'2026-12-23T12:00',temperature_2m:isParis?9:21,weather_code:0,is_day:1},daily:{time:['2026-12-23'],temperature_2m_max:[22],temperature_2m_min:[14],precipitation_probability_max:[5]}}}).catch(()=>{});
  }
  if(url.origin===new URL(base).origin){
   if(url.pathname.startsWith('/api/'))return route.fulfill({json:{places:[],city:null,events:[],cities:[]}});
   return route.continue();
  }
  return route.abort();
 });
 await page.goto(base+'/weather');
 const search=page.getByRole('combobox',{name:'City or coordinates'});
 await search.fill('Melbourne');await search.press('Enter');
 await page.getByRole('heading',{name:'Melbourne, Australia',exact:true}).waitFor();
 await page.getByText('21°',{exact:true}).first().waitFor();
 await search.fill('Paris, Texas, US');await search.press('Enter');
 await page.getByRole('heading',{name:'Paris, Texas, United States',exact:true}).waitFor();
 assert.equal(await page.getByText('21°',{exact:true}).count(),0,'old weather must not appear under new city');
 releaseWeather();await page.getByText('9°',{exact:true}).first().waitFor();
 assert.ok(lookupCalls<=2,'bounded lookup count');
 const before=weatherCalls;
 await page.goto(base+'/attractions');const city=page.getByRole('combobox',{name:'City or coordinates'});
 await city.fill('Melbourne');await city.press('Enter');
 await page.getByRole('button',{name:'Filters',exact:true}).waitFor();
 await page.waitForTimeout(1200);
 assert.equal(weatherCalls,before,'hidden optional attraction weather panel should not call API');
 await page.getByRole('button',{name:'Filters',exact:true}).click();
 await page.getByText(/Clear sky · 21°C/).waitFor();
 assert.equal(weatherCalls,before+1);
});
