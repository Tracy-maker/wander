const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
const origin=new URL(base).origin;
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Test requires an isolated local app.');

test('Pip and weather share qualified public-city lookup without selecting a catalogue namesake',async()=>{
 const browser=await chromium.launch(process.env.TEST_CHROMIUM_BINARY?{executablePath:process.env.TEST_CHROMIUM_BINARY}:{});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await page.clock.setFixedTime(new Date('2026-12-23T18:00:00Z'));
  const paris={name:'Paris',admin1:'Île-de-France',country:'France',country_code:'FR',latitude:48.8566,longitude:2.3522,timezone:'Europe/Paris'};
  const texas={name:'Paris',admin1:'Texas',country:'United States',country_code:'US',latitude:33.6609,longitude:-95.5555,timezone:'America/Chicago'};
  const searches=[],forecasts=[],models=[];
  await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:(_ok,fail)=>fail({code:1})}}));
  await page.route('**/*',r=>{
   const url=new URL(r.request().url());
   if(url.hostname==='geocoding-api.open-meteo.com'){
    searches.push([url.searchParams.get('name'),url.searchParams.get('countryCode')]);
    return r.fulfill({json:{results:[paris,texas]}});
   }
   if(url.hostname==='api.open-meteo.com'){
    forecasts.push([url.searchParams.get('latitude'),url.searchParams.get('longitude')]);
    return r.fulfill({json:{timezone:'America/Chicago',current:{time:'2026-12-23T12:00',temperature_2m:13,weather_code:0,is_day:1},daily:{time:['2026-12-23'],temperature_2m_max:[14],temperature_2m_min:[4],weather_code:[0]}}});
   }
   if(url.pathname==='/api/travel-agent'){models.push('unexpected');return r.fulfill({json:{answer:'Unexpected model call'}});}
   if(url.pathname.startsWith('/api/'))return r.fulfill({json:{status:'ok',places:[],events:[],cities:[]}});
   return url.origin===origin?r.continue():r.abort();
  });
  await page.goto(base+'/weather');
  await page.getByLabel('City or coordinates').fill('Paris');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  const choices=page.getByRole('region',{name:'Matching weather cities'});
  await choices.getByRole('button',{name:'Paris, Île-de-France, France',exact:true}).waitFor();
  await choices.getByRole('button',{name:'Paris, Texas, United States',exact:true}).click();
  await page.getByRole('heading',{name:'Your next 7 days'}).waitFor();
  assert.deepEqual(forecasts,[[String(texas.latitude),String(texas.longitude)]]);
  await page.getByRole('button',{name:'Ask Pip',exact:true}).click();
  const chat=page.getByRole('complementary',{name:'Pip travel assistant'});
  const ask=async text=>{await chat.getByRole('textbox',{name:'Ask Pip'}).fill(text);await chat.getByRole('button',{name:'Send',exact:true}).click();};
  await ask('What time is it in Paris?');
  await chat.getByText(/There are several places named Paris/).waitFor();
  assert.deepEqual(searches,[['Paris',null]],'weather and Pip share the one public lookup');
  await ask('What time is it in Paris, Texas, US?');
  await chat.getByText(/in Paris, Texas, United States right now/).waitFor();
  assert.deepEqual(searches,[['Paris',null],['Paris','US']]);
  assert.deepEqual(models,[]);
 }finally{await browser.close();}
});
