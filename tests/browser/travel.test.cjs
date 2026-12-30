const {fixtureWeatherClock}=require('./fixtures/weather-clock.cjs');
const {revealReceiptDetails}=require('./receipt-details.cjs');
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
async function withPage(fn,{denied=false,mobile=false,providerDown=false,globalPlaces=false,unratedPlaces=false,noPhotoPlaces=false,emptyEvents=false,partialEvents=false,eventsDown=false,cityGuideDown=false,freshLocation=false,width}={}){
 const browser=await chromium.launch({headless:true});
 try{
  const context=await browser.newContext({viewport:width?{width,height:900}:mobile?{width:390,height:844}:{width:1280,height:900},geolocation:{latitude:-37.81,longitude:144.96},permissions:denied?[]:['geolocation']});
  // Simulated inter-country moves are immediate; do not reuse the prior browser fix.
  if(freshLocation)await context.addInitScript(()=>{
   const geolocation=navigator.geolocation;
   const lookup=geolocation.getCurrentPosition.bind(geolocation);
   geolocation.getCurrentPosition=(success,error,options)=>lookup(success,error,{...options,maximumAge:0});
  });
  if(denied)await context.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:(_success,error)=>error({code:1})}}));
  const page=await context.newPage();page.setDefaultTimeout(12000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.pathname==='/api/travel-agent'){assert.equal(route.request().method(),'POST');return route.fulfill({json:{answer:'Pack a rain jacket for the test forecast.',trace:['get_packing_tips']}});}
   if(u.pathname==='/api/city-guide'){if(cityGuideDown)return route.fulfill({status:503,json:{message:'Fixture outage'}});const lat=Number(u.searchParams.get('lat')),lng=Number(u.searchParams.get('lng'));if(u.searchParams.get('mode')==='nearby')return route.fulfill({json:{cities:[]}});if(u.searchParams.get('mode')==='local')return route.fulfill({json:{city:{name:'Melbourne',country:'Australia',lat,lng,zone:'Australia/Melbourne'}}});return route.fulfill({json:{places:[{id:'qa-guide-'+lat,name:'QA Attraction '+lat,latitude:lat,longitude:lng,kind:'museum',summary:'A verified fixture attraction',admission:'free',website:'https://example.com/attraction',guidePhoto:{url:'https://example.com/qa-real.gif',source:'https://example.com/photo',author:'QA photographer',license:'CC BY 4.0'}}]}});}
   if(u.pathname==='/api/discover'){if(!globalPlaces)return route.fulfill({status:503,json:{message:'Fixture provider unavailable'}});const type=u.searchParams.get('type'),c=u.searchParams.get('cuisine'),lat=Number(u.searchParams.get('lat')),lng=Number(u.searchParams.get('lng'));return route.fulfill({json:{places:noPhotoPlaces?(type==='attractions'?[{id:'realpark',name:'Mapped Park',latitude:lat,longitude:lng,rating:null,admission:'free',kind:'park'},{id:'realmuseum',name:'Mapped Museum',latitude:lat+.01,longitude:lng,rating:null,admission:'paid',kind:'museum'},...(Number(u.searchParams.get('radius'))===50?[{id:'distant',name:'Mapped Distant Museum',latitude:lat+.35,longitude:lng,rating:null,admission:'free',kind:'museum'},{id:'outside',name:'Outside Radius',latitude:lat+.55,longitude:lng,rating:null,admission:'free',kind:'museum'}]:[])]:[{id:'realfood',name:'Mapped Korean Restaurant',latitude:lat,longitude:lng,rating:null,cuisine:[{name:'Korean'}]},{id:'realpizza',name:'Mapped Pizza',latitude:lat+.01,longitude:lng,rating:null,cuisine:[{name:'Pizza'}]}].filter(p=>!c||p.cuisine.some(x=>x.name.toLowerCase()===c))):unratedPlaces?[{id:'cafe',name:'QA Cafe',latitude:lat,longitude:lng,rating:null,photo:{images:{large:{url:'https://example.com/qa-real.gif'}}},},{id:'restaurant',name:'QA Restaurant',latitude:lat+.001,longitude:lng,rating:null,photo:{images:{large:{url:'https://example.com/qa-real.gif'}}},}]:type==='attractions'?[{id:'museum',name:'QA Museum',latitude:lat,longitude:lng,rating:4.8,photo:{images:{large:{url:'https://example.com/qa-real.gif'}}},source:'QA provider',admission:'paid',address:'10 Museum Street'},{id:'park',name:'QA Free Park',latitude:lat+.001,longitude:lng,rating:null,photo:{images:{large:{url:'https://example.com/qa-real.gif'}}},guidePhoto:{url:'https://example.com/explore-credited.gif',source:'https://example.com/photo',author:'QA credited photographer',license:'CC BY 4.0'},source:'QA provider',admission:'free',address:'20 Park Street',kind:'park'},{id:'unknown',name:'QA Unknown Gallery',latitude:lat+.002,longitude:lng,rating:null,photo:{images:{large:{url:'https://example.com/qa-real.gif'}}},source:'QA provider',admission:'unknown'}]:[{id:'k1',name:'QA Korean 1',latitude:lat,longitude:lng,rating:4.9,num_reviews:80,photo:{images:{large:{url:'https://example.com/qa-real.gif'}}},cuisine:[{name:'Korean'}],source:'QA provider'},{id:'k2',name:'QA Korean 2',latitude:lat+.01,longitude:lng,rating:4.2,photo:{images:{large:{url:'https://example.com/qa-broken.gif'},medium:{url:'https://example.com/qa-real.gif'}}},cuisine:[{name:'Korean'}],source:'QA provider'},{id:'p1',name:'QA Pizza',latitude:lat+.001,longitude:lng,rating:4.8,photo:{images:{large:{url:'https://example.com/qa-real.gif'}}},cuisine:[{name:'Pizza'}],source:'QA provider'},{id:'nophoto',name:'QA No Photo',latitude:lat+.002,longitude:lng,rating:null,cuisine:[{name:'Korean'}],source:'QA provider'},{id:'broken',name:'QA Broken Photo',latitude:lat+.003,longitude:lng,rating:null,photo:{images:{large:{url:'https://example.com/qa-broken.gif'}}},cuisine:[{name:'Korean'}],source:'QA provider'}].filter(p=>!c||p.cuisine.some(x=>x.name.toLowerCase()===c))}});}
   if(u.pathname==='/api/trip-location'){const lat=Number(u.searchParams.get('lat')),lng=Number(u.searchParams.get('lng'));const [country,currency]=lat>50&&lng<60?['RU','RUB']:lat>35&&lng>100&&lng<122?['CN','CNY']:lat>0?['JP','JPY']:['AU','AUD'];return route.fulfill({json:{country,currency,source:'device location'}});}
   if(u.pathname==='/api/events'){if(eventsDown)return route.fulfill({status:503,json:{message:'Provider error'}});if(emptyEvents||partialEvents)return route.fulfill({json:{events:[],sources:[],partial:partialEvents}});const from=u.searchParams.get('from'),to=u.searchParams.get('to'),today=new Intl.DateTimeFormat('en-CA',{timeZone:u.searchParams.get('zone')||'UTC',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());const day=today>=from&&today<=to?today:from,city=u.searchParams.get('city');return route.fulfill({json:{events:[{id:city+'-free',title:city+' Free Festival',start:day,end:day,cost:'free',venue:'Town Square',source:'QA provider',image:'https://example.com/qa-real.gif',imageCredit:'QA image',url:'https://example.com/free',venueWebsite:'https://example.com/venue'},{id:city+'-paid',title:city+' Paid Exhibition',start:day,end:day,cost:'paid',price:'20 AUD',venue:'Museum',source:'QA provider',image:'https://example.com/qa-broken.gif',url:'https://example.com/paid'},{id:city+'-unknown',title:city+' Unknown Event',start:day,end:day,cost:'unknown',source:'QA provider',url:'https://example.com/unknown'}],sources:['QA provider'],partial:false}});}
   if(u.origin===new URL(base).origin)return route.continue();
   if(u.hostname==='api.open-meteo.com')return route.fulfill({json:fixtureWeatherClock(forecast,u,new Date())});
   if(u.hostname==='geocoding-api.open-meteo.com')return route.fulfill({json:{results:[{name:'Rome',country:'Italy',latitude:41.9,longitude:12.5,timezone:'Europe/Rome'}]}});
   if(u.hostname==='overpass.private.coffee'&&providerDown)return route.fulfill({status:503,body:'Unavailable'});
   if(u.hostname==='data.melbourne.vic.gov.au')return route.fulfill({json:{results:[{trading_name:'Census QA Cafe',business_address:'QA Street',latitude:-37.812,longitude:144.963}]}});
   if(u.hostname==='overpass.private.coffee')return route.fulfill({json:{elements:[{type:'node',id:1,lat:-37.811,lon:144.961,tags:{name:'QA Cafe',amenity:'cafe'}},{type:'node',id:2,lat:-37.812,lon:144.962,tags:{name:'QA Restaurant',amenity:'restaurant'}}]}});
   if(u.hostname==='example.com'&&u.pathname==='/qa-real.gif')return route.fulfill({body:gif,contentType:'image/gif'});
   if(u.hostname==='example.com'&&u.pathname==='/qa-broken.gif')return route.fulfill({status:404,body:'missing'});
   if(u.hostname==='tile.openstreetmap.org')return route.fulfill({body:gif,contentType:'image/gif'});
   return route.abort();
  });
  await fn(page,errors);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
}
test('BR-01 guest home, navigation and public travel pages',async()=>withPage(async page=>{await page.goto(base);await page.getByRole('heading',{name:'Go a little further.'}).waitFor();await page.getByText('Made for curious minds.',{exact:false}).waitFor();await page.getByRole('heading',{name:'Plan your trip.',exact:true}).waitFor();await capture(page,'01-home');await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Travel Essentials',exact:true}).click();await page.getByRole('heading',{name:'Weather'}).waitFor();await page.getByRole('navigation',{name:'Travel Essentials tools'}).getByRole('link',{name:'World Clock',exact:true}).focus();await page.getByRole('navigation',{name:'Travel Essentials tools'}).getByRole('link',{name:'World Clock',exact:true}).click();await page.getByRole('heading',{name:'World Clock',exact:true}).waitFor();}));
test('BR-02 granted location, places search, map markers and unavailable ratings',async()=>withPage(async page=>{await page.goto(base+'/maps');await page.getByText(/Location found/).waitFor();await page.getByRole('heading',{name:'QA Cafe',exact:true}).waitFor();assert.ok(await page.locator('.leaflet-overlay-pane path').count()>=2);await capture(page,'03-explore-fixture');await page.getByRole('button',{name:'Explore QA Cafe',exact:true}).click();await page.getByRole('dialog',{name:'QA Cafe'}).waitFor();await page.getByRole('button',{name:'Close place details'}).click();assert.equal(await page.getByLabel('Rating',{exact:true}).count(),0);assert.equal(await page.getByLabel('Sort by').locator('option[value=rating]').count(),0);assert.equal(await page.getByRole('heading',{name:'QA Cafe',exact:true}).count(),1);},{globalPlaces:true,unratedPlaces:true}));
test('BR-03 denied location still supports manual city search',async()=>withPage(async page=>{await page.goto(base+'/maps');await page.getByText(/Location permission denied/).waitFor();await page.getByLabel('City or coordinates').fill('Rome');await page.getByRole('button',{name:'Search',exact:true}).click();await page.getByText(/Map area: Rome, Italy/).waitFor();await page.getByRole('heading',{name:'QA Cafe',exact:true}).waitFor();},{denied:true,globalPlaces:true,unratedPlaces:true}));
test('BR-04 weather forecast and AI conversation render with mocked providers',async()=>withPage(async page=>{await page.goto(base+'/weather');await page.getByText('Rain or showers',{exact:true}).first().waitFor();await page.getByRole('heading',{name:'Your next 7 days'}).waitFor();await page.getByRole('button',{name:'Ask Pip',exact:true}).click();const assistant=page.getByRole('complementary',{name:'Pip travel assistant'});await assistant.getByRole('textbox',{name:'Ask Pip'}).fill('What should I pack near me today?');await assistant.getByRole('button',{name:'Send',exact:true}).click();await page.getByText('Pack a rain jacket for the test forecast.').waitFor();assert.equal(await page.getByText(/Tools used:/).count(),0);await capture(page,'02-weather-ai-fixture');}));
test('BR-05 world clock updates every second and responds to selection',async()=>withPage(async page=>{await page.clock.install({time:new Date('2026-12-06T00:00:00Z')});await page.goto(base+'/time');await page.getByRole('heading',{name:'World Clock',exact:true}).waitFor();const local=page.getByRole('article',{name:'Device local time'}).locator('strong');const initial=await local.textContent();await page.clock.runFor(1250);await page.waitForFunction(previous=>document.querySelector('.ww-device-clock strong')?.textContent!==previous,initial);await page.getByRole('region',{name:'My city clocks'}).getByRole('button',{name:'Tokyo',exact:true}).click();await page.locator('.ww-city-spotlight').getByRole('heading',{name:'Tokyo'}).waitFor();assert.equal(await page.locator('.ww-city-grid').count(),0);assert.ok(await page.locator('.ww-saved-city').count()<=7);await capture(page,'04-world-clock');}));
test('BR-06 legacy login and account routes redirect to the guest events page',async()=>withPage(async page=>{await page.goto(base+'/profile');await page.waitForURL('**/events');await page.getByRole('heading',{name:'Agenda'}).waitFor();assert.equal(await page.getByRole('navigation',{name:'Main navigation'}).getByText('Sign in',{exact:true}).count(),0);await page.goto(base+'/Login');await page.waitForURL('**/events');}));
test('BR-07 mobile home, clock, weather and map stay within viewport',async()=>withPage(async page=>{for(const path of ['/','/time','/weather','/maps','/attractions','/events','/trip','/help','/trip/pip/preview']){await page.goto(base+path);await page.locator('main').waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,path);}}, {mobile:true}));

test('BR-08 personal city clock can add, set home, reload and remove with weather',async()=>withPage(async page=>{await page.goto(base+'/time');const board=page.getByRole('region',{name:'My city clocks'});await board.getByText(/19°C · Rain or showers/).first().waitFor();await page.getByLabel('Find a clock city').fill('Rome');await page.getByRole('button',{name:'Find city'}).click();assert.equal(await page.getByRole('button',{name:'Add favorite'}).isDisabled(),true);await board.getByRole('button',{name:'Remove New York'}).click();await page.getByRole('button',{name:'Find city'}).click();await page.getByRole('button',{name:'Add favorite'}).click();await board.getByRole('button',{name:'Remove Rome, Italy'}).waitFor();await page.reload();await board.getByRole('button',{name:'Remove Rome, Italy'}).waitFor();await page.getByLabel('Find a clock city').fill('Rome');await page.getByRole('button',{name:'Find city'}).click();await page.getByRole('button',{name:'Set as home'}).click();await board.locator('.ww-saved-home').getByRole('button',{name:'Rome, Italy'}).waitFor();assert.equal(await board.getByRole('button',{name:'Remove Rome, Italy'}).count(),0);await board.getByRole('button',{name:'Remove London'}).click();assert.equal(await board.getByRole('button',{name:'Remove London'}).count(),0);await capture(page,'05-personal-city-clocks');}));

test('BR-09 photo-free census fallback remains accessible without illustrations',async()=>withPage(async page=>{await page.goto(base+'/maps');await page.getByRole('heading',{name:'Census QA Cafe',exact:true}).waitFor();await page.getByRole('button',{name:'Explore Census QA Cafe',exact:true}).click();await page.getByRole('dialog',{name:'Census QA Cafe'}).waitFor();await page.getByRole('button',{name:'Close place details'}).click();assert.equal(await page.getByRole('link',{name:'View on map ↗',exact:true}).count(),0);},{providerDown:true}));

test('BR-10 Travel City events remain unchanged and nearby cities display attractions',async()=>withPage(async page=>{
 await page.goto(base+'/events');
 await page.getByLabel('Find event city').fill('Tokyo');
 await page.getByRole('button',{name:'Find city'}).click();
 await page.getByRole('button',{name:'Set travel city'}).click();
 const primary=page.getByRole('region',{name:'Travel city monthly events calendar'});
 await primary.getByRole('heading',{name:/^Tokyo, Japan ·/}).waitFor();
 const nearby=primary.getByRole('complementary',{name:'NEARBY CITY attractions'});
 await nearby.getByRole('heading',{name:'Nearby City',exact:true}).scrollIntoViewIfNeeded();
 const cityFilter=nearby.getByRole('combobox',{name:'Nearby city',exact:true});
 assert.match(await cityFilter.inputValue(),/:Yokohama:/);
 await nearby.getByRole('heading',{name:/^QA Attraction 35\.4437$/}).waitFor();
 await cityFilter.selectOption(await cityFilter.getByRole('option',{name:/^Kamakura/}).getAttribute('value'));
 assert.equal(await nearby.getByRole('region',{name:'Sightseeing in Yokohama',exact:true}).count(),0);
 await nearby.getByRole('heading',{name:/^QA Attraction 35\.3192$/}).waitFor();
 await primary.getByText('Tokyo Paid Exhibition').waitFor();
 assert.equal(await primary.locator('.ww-paid').count(),1);
 await primary.getByLabel('Filter events').selectOption('free');
 await primary.getByText('Tokyo Free Festival').waitFor();
 assert.equal(await primary.locator('.ww-paid').count(),0);
 assert.equal(await page.getByText('Your favorite city',{exact:true}).count(),0);
 assert.equal(await page.getByRole('button',{name:'Add favorite city'}).count(),0);
 await capture(page,'06-events');
},{denied:true}));
test('BR-11 food cuisine ranking and independent attractions page',async()=>withPage(async page=>{await page.goto(base+'/maps');await page.getByRole('heading',{name:'QA Korean 1',exact:true}).waitFor();await page.getByLabel('Cuisine').selectOption('korean');await page.getByRole('heading',{name:'QA Korean 2',exact:true}).waitFor();assert.equal(await page.getByRole('heading',{name:'QA Pizza',exact:true}).count(),0);const names=await page.getByRole('region',{name:'Nearby places'}).locator('article h3').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')));assert.deepEqual(names.filter(n=>['QA Korean 1','QA Korean 2'].includes(n)),['QA Korean 1','QA Korean 2']);assert.ok(names.includes('QA No Photo'));await page.getByLabel('Cuisine').selectOption('pizza');await page.getByRole('heading',{name:'QA Pizza',exact:true}).waitFor();assert.equal(await page.getByRole('heading',{name:'QA Korean 1',exact:true}).count(),0);await page.goto(base+'/attractions');await page.getByRole('heading',{name:'Explore'}).waitFor();await page.getByRole('heading',{name:'QA Museum',exact:true}).waitFor();assert.equal(await page.getByLabel('Cuisine').count(),0);},{globalPlaces:true}));

test('BR-12 attractions recommend quality by default without admission filters or redundant route modes',async()=>withPage(async page=>{await page.goto(base+'/attractions');const list=page.getByRole('region',{name:'Nearby places'});await list.getByRole('heading',{name:'QA Free Park',exact:true}).waitFor();await page.getByRole('button',{name:'Filters',exact:true}).click();assert.equal(await page.getByLabel('Sort by').inputValue(),'recommended');assert.equal(await page.getByLabel('Admission',{exact:true}).count(),0);assert.equal(await page.getByLabel('Sort by').locator('option[value=free]').count(),0);await list.getByRole('heading',{name:'QA Museum',exact:true}).waitFor();await list.getByText('20 Park Street',{exact:true}).waitFor();assert.equal(await list.getByText(/^(?:Free admission|Paid admission|🎟 Paid admission|Check admission)$/).count(),0);assert.equal(await list.locator('a[href*="travelmode="]').count(),0);assert.equal(await list.getByRole('img',{name:'QA Free Park',exact:true}).count(),0);assert.equal(await list.getByText('Illustration',{exact:true}).count(),0);await capture(page,'07-attraction-guide');},{globalPlaces:true}));

test('BR-13 saved favorites and multi-currency expenses persist after simplifying My Trip',async()=>withPage(async page=>{
 await page.goto(base+'/attractions');await page.getByRole('button',{name:'Save QA Free Park',exact:true}).click();await page.getByRole('button',{name:'Unsave QA Free Park',exact:true}).waitFor();
 await page.goto(base+'/maps');await page.getByRole('button',{name:'Save QA Korean 1',exact:true}).click();await page.goto(base+'/events');const event=page.getByRole('region',{name:'Travel city monthly events calendar'});await event.getByRole('button',{name:/^Save .* Free Festival$/}).click();
 await page.goto(base+'/trip#trip-favorites');const favorites=page.getByRole('region',{name:'Saved places'}),budget=page.getByRole('region',{name:'Daily log'}),calendar=page.getByRole('region',{name:'Monthly spending calendar'});
 await favorites.getByRole('heading',{name:'QA Free Park'}).waitFor();await favorites.getByRole('heading',{name:/Free Festival/}).waitFor();assert.equal(await page.getByRole('region',{name:'Daily itinerary'}).count(),0);
 await page.getByRole('navigation',{name:'My Trip sections'}).getByRole('link',{name:'Daily Spending',exact:true}).click();
 assert.equal(await favorites.count(),0);
 await budget.getByRole('button',{name:/Use local currency/}).click();await budget.getByText(/Local currency: AUD/).waitFor();await budget.getByRole('button',{name:'Set limit',exact:true}).click();await budget.getByRole('textbox',{name:'Spending limit',exact:true}).fill('100');await budget.getByRole('button',{name:'Save',exact:true}).click();await revealReceiptDetails(budget);await budget.getByLabel('Expense type').selectOption('Lunch');await budget.getByLabel('Expense amount').fill('abc');await budget.getByRole('alert').filter({hasText:'Enter a valid number'}).waitFor();assert.equal(await budget.getByLabel('Expense amount').inputValue(),'');await budget.getByRole('button',{name:'Add expense'}).click();assert.equal(await calendar.locator('button[aria-expanded]').filter({hasText:'Lunch'}).count(),0);await budget.getByLabel('Expense amount').fill('12.50');await budget.getByRole('button',{name:'Add expense'}).click();await calendar.locator('button[aria-expanded]').filter({hasText:'Lunch'}).waitFor();assert.match(await budget.locator('.ww-budget-total').textContent(),/87\.50/);const today=await budget.getByLabel('Log date').inputValue();await calendar.locator('.ww-calendar-detail .ww-calendar-amount').filter({hasText:/12\.50/}).waitFor();assert.doesNotMatch(await calendar.getByRole('button',{name:'Spending on '+today}).innerText(),/12\.50/);assert.equal(await calendar.getByRole('button',{name:'Spending on '+today}).locator('[aria-label=Food]').count(),1);const b=await calendar.boundingBox(),c=await budget.boundingBox();assert.ok(b.x+b.width<=c.x+1,'desktop spending order: calendar ledger left, recording form right');await calendar.getByRole('button',{name:'Previous month'}).click();await calendar.getByRole('button',{name:'Today',exact:true}).click();assert.equal(await budget.getByLabel('Log date').inputValue(),today);
 await page.context().setGeolocation({latitude:35.68,longitude:139.69});await budget.getByRole('button',{name:/Use local currency/}).click();await budget.getByText(/Local currency: JPY/).waitFor();assert.equal(await budget.getByLabel('Budget currency').inputValue(),'JPY');
 await budget.getByRole('button',{name:'Set limit',exact:true}).click();await budget.getByRole('textbox',{name:'Spending limit',exact:true}).fill('50000');await budget.getByRole('button',{name:'Save',exact:true}).click();await budget.getByLabel('Expense amount').fill('1500');await budget.getByRole('button',{name:'Add expense'}).click();await calendar.locator('button[aria-expanded]').filter({hasText:'Meal'}).waitFor();await budget.getByText('Expense added.',{exact:true}).waitFor();assert.match(await budget.locator('.ww-budget-total').textContent(),/48,500/);
 await page.reload();await budget.getByLabel('Budget currency').waitFor();assert.equal(await budget.getByLabel('Budget currency').inputValue(),'JPY');await calendar.locator('button[aria-expanded]').filter({hasText:'Lunch'}).waitFor();await calendar.locator('button[aria-expanded]').filter({hasText:'Meal'}).waitFor();await budget.getByLabel('Budget currency').selectOption('AUD');assert.match(await budget.locator('.ww-budget-total').textContent(),/87\.50/);assert.equal(await budget.getByRole('heading',{name:'Expense history'}).count(),0);const lunch=calendar.locator('button[aria-expanded]').filter({hasText:'Lunch'});assert.equal(await lunch.getAttribute('aria-expanded'),'false');await calendar.getByRole('button',{name:'Edit expense Lunch'}).waitFor();await calendar.getByRole('button',{name:'Edit expense Lunch'}).click();const edit=calendar.getByRole('form',{name:'Edit expense'});await edit.getByLabel('Amount',{exact:true}).fill('abc');await edit.getByRole('button',{name:'Save changes'}).click();await edit.getByRole('alert').waitFor();await edit.getByLabel('Amount',{exact:true}).fill('20');await edit.getByRole('button',{name:'Save changes'}).click();assert.match(await budget.locator('.ww-budget-total').textContent(),/80\.00/);const prev=new Date(today+'T12:00:00Z');prev.setUTCDate(prev.getUTCDate()-1);const yesterday=prev.toISOString().slice(0,10);if(yesterday.slice(0,7)!==today.slice(0,7))await calendar.getByRole('button',{name:'Previous month'}).click();await calendar.getByRole('button',{name:'Spending on '+yesterday,exact:true}).click();assert.equal(await calendar.locator('button[aria-expanded]').filter({hasText:'Lunch'}).count(),0);await calendar.getByText('No expenses recorded.').waitFor();await calendar.getByRole('button',{name:'Today',exact:true}).click();await calendar.locator('button[aria-expanded]').filter({hasText:'Lunch'}).waitFor();await capture(page,'08-trip-planner');await lunch.click();page.once('dialog',dialog=>dialog.dismiss());await calendar.getByRole('button',{name:'Delete expense Lunch'}).click();assert.equal(await lunch.count(),1);page.once('dialog',dialog=>dialog.accept());await calendar.getByRole('button',{name:'Delete expense Lunch'}).click();assert.match(await budget.locator('.ww-budget-total').textContent(),/100\.00/);
 },{globalPlaces:true,freshLocation:true}));
test('BR-14 Melbourne event empty state is friendly without a redundant calendar link',async()=>withPage(async page=>{await page.goto(base+'/events');const col=page.getByRole('region',{name:'Travel city monthly events calendar'});await col.getByText(/No verified listings for (?:today|this date)/).waitFor();assert.equal(await col.locator('.ww-month-guide').count(),0);assert.equal(await col.getByText('No records were returned by the connected sources for this date. Other events may exist.',{exact:true}).count(),1);},{emptyEvents:true}));
test('BR-15 event service failure offers retry instead of claiming no events',async()=>withPage(async page=>{await page.goto(base+'/events');const col=page.getByRole('region',{name:'Travel city monthly events calendar'});await col.getByText(/event listings are unavailable/).waitFor();await col.getByRole('button',{name:'Retry'}).waitFor();assert.equal(await col.getByText(/No verified listings/).count(),0);},{eventsDown:true}));
test('BR-16 weather-aware attraction recommendations use real forecast state without excluding admission types',async()=>withPage(async page=>{await page.goto(base+'/attractions');await page.getByRole('button',{name:'Filters',exact:true}).click();await page.getByLabel("Match today's weather").check();await page.getByText(/Indoor places get priority/).waitFor();await page.getByRole('heading',{name:'QA Free Park',exact:true}).waitFor();await page.getByRole('heading',{name:'QA Museum',exact:true}).waitFor();assert.equal(await page.getByLabel('Admission',{exact:true}).count(),0);await page.getByLabel("Match today's weather").uncheck();assert.equal(await page.getByText(/Indoor places get priority/).count(),0);},{globalPlaces:true}));

test('BR-17 only real photos render; missing or failed photos retain functional text cards',async()=>withPage(async page=>{await page.goto(base+'/maps');const list=page.getByRole('region',{name:'Nearby places'});await list.getByRole('img',{name:'QA Korean 1',exact:true}).waitFor();await list.getByRole('heading',{name:'QA No Photo',exact:true}).waitFor();const broken=list.locator('article').filter({has:page.getByRole('heading',{name:'QA Broken Photo',exact:true})});await broken.scrollIntoViewIfNeeded();await broken.getByRole('button',{name:'Explore QA Broken Photo',exact:true}).waitFor();await broken.locator('img').waitFor({state:'detached'});assert.equal(await broken.getByRole('heading',{name:'QA Broken Photo',exact:true}).count(),1);await broken.getByRole('button',{name:'Explore QA Broken Photo',exact:true}).click();await page.getByRole('dialog',{name:'QA Broken Photo'}).waitFor();await page.getByRole('button',{name:'Close place details'}).click();assert.equal(await list.locator('.ww-illustrated-photo,.ww-event-cartoon').count(),0);assert.equal(await list.getByRole('heading',{name:'QA Korean 1',exact:true}).count(),1);assert.equal(await list.getByRole('link',{name:'QA Korean 1',exact:true}).count(),0);await capture(page,'09-real-place-photos');},{globalPlaces:true}));

test('BR-18 home keeps one entry per travel workspace in the navigation and opens Explore on a fresh page',async()=>withPage(async page=>{await page.goto(base);const nav=page.getByRole('navigation',{name:'Main navigation'});const menu=page.getByRole('button',{name:'Open navigation',exact:true});await page.locator('button.ww-menu').waitFor({state:'attached'});if(await menu.isVisible())await menu.click();await nav.getByRole('link',{name:'Home',exact:true}).waitFor();assert.deepEqual(await nav.getByRole('link').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('href'))),['/','/attractions','/events','/travel-essentials','/trip']);for(const link of await nav.getByRole('link').all())assert.equal(await link.isVisible(),true);const close=page.getByRole('button',{name:'Close navigation',exact:true});if(await close.isVisible())await close.click();assert.equal(await page.locator('.ww-feature-strip').count(),0);await page.locator('.ww-home-finale').getByRole('link',{name:'Start Exploring',exact:true}).click();await page.waitForURL('**/attractions');await page.getByRole('heading',{name:'Explore'}).waitFor();assert.equal(await page.evaluate(()=>window.scrollY),0);await capture(page,'10-home-navigation');}));
test('BR-19 mobile toolkit links fit and map pages allow normal vertical scrolling',async()=>withPage(async page=>{await page.goto(base);const menu=page.getByRole('button',{name:'Open navigation',exact:true});await menu.click();const nav=page.getByRole('navigation',{name:'Main navigation'});assert.deepEqual(await nav.getByRole('link').evaluateAll(links=>links.map(link=>link.getAttribute('href'))),['/','/attractions','/events','/travel-essentials','/trip']);for(const link of await nav.getByRole('link').all())assert.equal(await link.isVisible(),true);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await nav.getByRole('link',{name:'Travel Essentials',exact:true}).click();await page.getByRole('navigation',{name:'Travel Essentials tools'}).getByRole('link',{name:'Currency',exact:true}).focus();await page.getByRole('navigation',{name:'Travel Essentials tools'}).getByRole('link',{name:'Currency',exact:true}).click();await page.waitForURL('**/travel-essentials/currency');for(const p of ['/maps','/attractions']){await page.goto(base+p);await page.locator('.ww-place-list article').first().waitFor();const list=page.locator('.ww-place-list'),map=page.locator('.ww-map-canvas');assert.equal(await list.evaluate(el=>getComputedStyle(el).overflowY),'visible');assert.equal(await map.locator('.leaflet-container').evaluate(el=>getComputedStyle(el).touchAction),'pan-y');await map.scrollIntoViewIfNeeded();const before=await page.evaluate(()=>scrollY);await map.hover();await page.mouse.wheel(0,400);await page.waitForFunction(y=>scrollY>y,before);await page.getByRole('button',{name:'Move map',exact:true}).click();await page.locator('.ww-map-unlocked').waitFor();await page.getByRole('button',{name:'Done exploring',exact:true}).click();await page.locator('.ww-map-locked').waitFor();assert.equal(await map.locator('.leaflet-container').evaluate(el=>getComputedStyle(el).touchAction),'pan-y');}},{mobile:true,globalPlaces:true}));

test('BR-20 place cards open details and allow saving without redundant map or route links',async()=>withPage(async page=>{for(const [path,name] of [['/maps','QA Pizza'],['/maps','QA Korean 1'],['/attractions','QA Free Park']]){await page.goto(base+path);await page.getByRole('button',{name:'Explore '+name,exact:true}).click();const detail=page.getByRole('dialog',{name});await detail.waitFor();await detail.getByRole('heading',{name,exact:true}).waitFor();assert.match(await detail.getByRole('link',{name:'Get directions to '+name}).getAttribute('href'),/google\.com\/maps\/dir\/\?api=1&destination=/);assert.equal(await detail.locator('a[href*="travelmode="]').count(),0);assert.equal(await page.locator('a[href*="travelmode="]').count(),0);assert.equal(await page.getByRole('link',{name:/^View (on )?map/}).count(),0);await detail.getByRole('button',{name:'Save '+name,exact:true}).click();await detail.getByRole('button',{name:'Unsave '+name,exact:true}).waitFor();await detail.getByRole('button',{name:'Close place details'}).click();await detail.waitFor({state:'hidden'});const card=page.locator('.ww-discovery-card').filter({has:page.getByRole('heading',{name,exact:true})});const positions=await card.locator('.ww-food-actions > *').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().top));const directAdd=await card.getByRole('button',{name:'Add '+name+' to a trip',exact:true}).count();assert.ok(directAdd<=1);assert.equal(positions.length,3+directAdd);assert.ok(positions.every(y=>Math.abs(y-positions[0])<2));assert.match(await card.getByRole('link',{name:'Get directions to '+name}).getAttribute('href'),/destination=/);assert.ok(await page.locator('.ww-place-list').getByRole('button',{name:'Unsave '+name,exact:true}).count());}},{globalPlaces:true}));

test('BR-PIP-01 global mascot floats, drags, persists and retains chat across navigation',async()=>withPage(async page=>{
 await page.goto(base);const launcher=page.getByRole('button',{name:'Ask Pip',exact:true});await launcher.waitFor();const r=await launcher.boundingBox();
 await page.mouse.move(r.x+r.width/2,r.y+r.height/2);await page.mouse.down();await page.mouse.move(140,180,{steps:8});await page.mouse.up();
 assert.equal(await page.locator('.pip-launch-float').count(),1);await launcher.click();
 const panel=page.getByRole('complementary',{name:'Pip travel assistant'});await panel.waitFor();await panel.getByRole('button',{name:'Pip settings'}).click();
 assert.ok(await panel.evaluate(el=>el.classList.contains('pip-float')));
 await panel.getByRole('button',{name:'Hello, Pip!',exact:true}).click();await panel.getByText('Hey! Good to see you.',{exact:false}).waitFor();
 await panel.getByLabel('Ask Pip').fill('What should I pack in Tokyo?');await panel.getByRole('button',{name:'Send',exact:true}).click();await panel.getByText('Pack a rain jacket for the test forecast.').waitFor();
 await panel.getByRole('navigation',{name:'Pip shortcuts'}).getByRole('link',{name:'Explore',exact:true}).click();await page.waitForURL('**/attractions');await panel.getByText('Pack a rain jacket for the test forecast.').waitFor();
 await panel.getByRole('button',{name:'Minimise Pip'}).click();await page.reload();await page.locator('.pip-launch-float').waitFor();
 await capture(page,'12-pip-global');
}));
test('Pip opens beside the current mascot and has no position settings',async()=>withPage(async page=>{
 await page.goto(base);const launch=page.getByRole('button',{name:'Ask Pip',exact:true});await launch.waitFor();
 const before=await launch.boundingBox();await page.mouse.move(before.x+38,before.y+38);await page.mouse.down();await page.mouse.move(125,125,{steps:8});await page.mouse.up();
 const anchor=await launch.boundingBox();await launch.click();const panel=page.getByRole('complementary',{name:'Pip travel assistant'});await panel.waitFor();const rect=await panel.boundingBox(),v=page.viewportSize();
 assert.ok(Math.abs(rect.x-anchor.x)<2);assert.ok(rect.y>=0&&rect.y+rect.height<=v.height+1);
 await panel.getByRole('button',{name:'Pip settings'}).click();assert.equal(await panel.getByLabel('Pip position').count(),0);assert.equal(await panel.getByRole('button',{name:'Reset position'}).count(),0);
 await panel.getByRole('button',{name:'Minimise Pip'}).click();const after=await launch.boundingBox();assert.ok(Math.abs(after.x-anchor.x)<2&&Math.abs(after.y-anchor.y)<2);
}));
test('BR-PIP-02 mobile floating assistant stays within viewport and opens on every travel page',async()=>withPage(async page=>{
 for(const path of ['/','/weather','/maps','/attractions','/events','/time','/trip']){await page.goto(base+path);const launch=page.getByRole('button',{name:'Ask Pip',exact:true});await launch.click();const panel=page.getByRole('complementary',{name:'Pip travel assistant'});await panel.getByRole('button',{name:'Pip settings'}).click();assert.ok(await panel.evaluate(el=>el.classList.contains('pip-float')));const b=await panel.boundingBox(),v=page.viewportSize();assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=v.width+1&&b.y+b.height<=v.height+1,path);await panel.getByRole('button',{name:'Minimise Pip'}).click();}
},{mobile:true}));

test('BR-COFFEE-01 donation card is removed',async()=>withPage(async page=>{await page.goto(base);await page.getByRole('button',{name:'Ask Pip',exact:true}).waitFor();assert.equal(await page.getByRole('region',{name:'Support WanderWhiz'}).count(),0);},{mobile:true}));

test('BR-PIP-03 friendly local-time bubble can be dismissed and disabled persistently',async()=>withPage(async page=>{
 await page.clock.install({time:new Date(2026,11,6,12,30)});
 await page.goto(base);const hello=page.getByRole('complementary',{name:"Pip's little hello"});
 await page.clock.runFor(2000);await hello.waitFor();assert.equal(await hello.getAttribute('data-period'),'lunch');
 const b=await hello.boundingBox(),v=page.viewportSize();assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=v.width+1&&b.y+b.height<=v.height+1);
 await hello.getByRole('button',{name:'Dismiss Pip greeting'}).click();await hello.waitFor({state:'hidden'});
 await page.getByRole('button',{name:'Ask Pip',exact:true}).click();
 const panel=page.getByRole('complementary',{name:'Pip travel assistant'});await panel.getByRole('button',{name:'Pip settings'}).click();await panel.getByLabel('Friendly greetings').uncheck();await panel.getByRole('button',{name:'Minimise Pip'}).click();
 await page.reload();await page.clock.runFor(3000);assert.equal(await hello.count(),0);
},{mobile:true}));

test('BR-EVENT-TEXT Events agenda keeps photos off the list and preserves details',async()=>withPage(async page=>{
 await page.goto(base+'/events');const region=page.getByRole('region',{name:'Travel city monthly events calendar'});const agenda=region.locator('.ww-month-agenda-list');const free=agenda.locator('article').filter({hasText:'Free Festival'}),paid=agenda.locator('article').filter({hasText:'Paid Exhibition'});
 await free.getByRole('heading',{name:/Free Festival/}).waitFor();
 await free.getByText('Town Square',{exact:true}).waitFor();await paid.getByText(/20 AUD/).waitFor();
 assert.equal(await agenda.locator('img,.ww-event-art,.ww-event-cartoon').count(),0);
 await free.getByRole('button',{name:/^Details for .* Free Festival$/}).click();
 assert.equal(await free.getByRole('link',{name:'View event details'}).getAttribute('href'),'https://example.com/free');
 assert.equal(await free.getByRole('link',{name:'Visit website'}).getAttribute('href'),'https://example.com/venue');
 await capture(page,'14-compact-event-list');
}));

test('weather page omits default and inline source labels',async()=>withPage(async page=>{await page.goto(base+'/weather');await page.getByRole('heading',{name:'Melbourne',exact:true}).waitFor();await page.getByRole('heading',{name:'Dress and pack for your day'}).waitFor();assert.equal(await page.getByText(/Forecast source:/).count(),0);assert.equal(await page.getByText('Melbourne, Australia (default)',{exact:true}).count(),0);}));

test('QA city recommendations stay useful during a complete live API outage',async()=>withPage(async page=>{
 const failed=[];
 page.on('response',response=>{
  const url=new URL(response.url());
  if(url.pathname==='/api/city-guide'&&response.status()===503)failed.push([url.searchParams.get('mode'),Number(url.searchParams.get('lat'))]);
 });
 await page.goto(base+'/events');
 await page.getByLabel('Find event city').fill('Melbourne');
 await page.getByRole('button',{name:'Find city'}).click();
 await page.getByRole('button',{name:'Set travel city'}).click();
 const nearby=page.getByRole('complementary',{name:'NEARBY CITY attractions'});
 const cityFilter=nearby.getByRole('combobox',{name:'Nearby city',exact:true});
 assert.match(await cityFilter.inputValue(),/:Geelong:/);
 await nearby.getByRole('heading',{name:'Eastern Beach Reserve',exact:true}).waitFor();
 await nearby.getByRole('heading',{name:'Carousel Geelong',exact:true}).scrollIntoViewIfNeeded();
 await nearby.getByText(/Sightseeing listings are temporarily unavailable/).waitFor();
 await cityFilter.selectOption(await cityFilter.getByRole('option',{name:/^Ballarat/}).getAttribute('value'));
 await nearby.getByRole('heading',{name:'Sovereign Hill',exact:true}).waitFor();
 assert.equal(await nearby.getByRole('region',{name:'Sightseeing in Geelong',exact:true}).count(),0);
 assert.ok(failed.some(([mode,lat])=>mode==='nearby'&&lat<0));
 assert.ok(failed.some(([mode,lat])=>mode==='attractions'&&lat===-38.1499));
 assert.equal(await page.getByText('Your favorite city',{exact:true}).count(),0);
},{providerDown:true,denied:true,cityGuideDown:true,eventsDown:true}));
test('QA all seven pages fit narrow phones and tablets',async()=>{for(const width of [320,768])await withPage(async page=>{for(const path of ['/','/weather','/maps','/attractions','/time','/events','/trip']){await page.goto(base+path);await page.locator('main').waitFor();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),path+' at '+width);}}, {width});});

test('QA rating and cuisine filters operate on real available data, with concise empty state on both discovery pages',async()=>withPage(async page=>{await page.goto(base+'/maps');const list=page.getByRole('region',{name:'Nearby places'});await list.getByRole('heading',{name:'QA Korean 1',exact:true}).waitFor();await page.getByLabel('Cuisine').selectOption('korean');await list.getByRole('heading',{name:'QA Korean 2',exact:true}).waitFor();await page.getByLabel('Rating',{exact:true}).selectOption('4.5');assert.equal(await list.getByRole('heading',{name:'QA Korean 2',exact:true}).count(),0);assert.equal(await list.getByRole('heading',{name:'QA Korean 1',exact:true}).count(),1);await page.getByLabel('Cuisine').selectOption('pizza');await list.getByRole('heading',{name:'QA Pizza',exact:true}).waitFor();assert.equal(await page.getByLabel('Rating',{exact:true}).inputValue(),'');assert.equal(await page.getByText(/Ratings first when available|Ratings are shown when available|See more on Google Maps|Discover places automatically/i).count(),0);await page.goto(base+'/attractions');await list.getByRole('heading',{name:'QA Museum',exact:true}).waitFor();await page.getByRole('button',{name:'Filters',exact:true}).click();await page.getByLabel('Sort by').selectOption('rating');assert.equal(await list.locator('article h3').first().getAttribute('aria-label'),'QA Museum');await list.getByRole('heading',{name:'QA Free Park',exact:true}).waitFor();assert.equal(await page.getByLabel('Admission',{exact:true}).count(),0);assert.equal(await list.getByRole('heading',{name:'QA Museum',exact:true}).count(),1);assert.equal(await page.getByText(/Ratings first when available|Ratings are shown when available|See more on Google Maps|Discover places automatically/i).count(),0);assert.equal(await list.getByRole('link',{name:'View on map ↗',exact:true}).count(),0);},{globalPlaces:true}));

test('QA photo fallback tries same-place alternatives and excludes exhausted images',async()=>withPage(async page=>{await page.goto(base+'/maps');const list=page.getByRole('region',{name:'Nearby places'});await page.getByLabel('Cuisine').selectOption('korean');const second=list.locator('article').filter({has:page.getByRole('heading',{name:'QA Korean 2',exact:true})});await second.scrollIntoViewIfNeeded();await page.waitForFunction(()=>{const el=Array.from(document.querySelectorAll('.ww-place-list img')).find(el=>el.alt==='QA Korean 2');if(!el)return false;el.loading='eager';return true;});await page.waitForFunction(()=>Array.from(document.querySelectorAll('.ww-place-list img')).some(el=>el.alt==='QA Korean 2'&&el.src.includes('qa-real.gif')&&el.complete&&el.naturalWidth>0));assert.equal(await second.getByText('Illustration',{exact:true}).count(),0);await page.getByLabel('Cuisine').selectOption('pizza');await list.getByRole('heading',{name:'QA Pizza',exact:true}).waitFor();assert.equal(await list.locator('.ww-illustrated-photo').count(),0);},{globalPlaces:true}));

test('QA live-data shape: zero photos and zero reviews must not erase either discovery page',async()=>withPage(async page=>{await page.goto(base+'/maps');const list=page.getByRole('region',{name:'Nearby places'});await list.getByRole('heading',{name:'Mapped Korean Restaurant',exact:true}).waitFor();assert.equal(await list.locator('article').count(),2);assert.equal(await list.locator('img,.ww-illustrated-photo').count(),0);assert.equal(await page.getByLabel('Rating',{exact:true}).count(),0);await page.getByLabel('Cuisine').selectOption('pizza');await list.getByRole('heading',{name:'Mapped Pizza',exact:true}).waitFor();assert.equal(await list.getByRole('heading',{name:'Mapped Korean Restaurant',exact:true}).count(),0);await list.getByRole('button',{name:'Explore Mapped Pizza',exact:true}).click();await page.getByRole('dialog',{name:'Mapped Pizza'}).waitFor();await page.getByRole('button',{name:'Close place details'}).click();await page.getByLabel('Cuisine').selectOption('thai');await list.getByText('No matching food listings found nearby.',{exact:true}).waitFor();assert.equal(await list.locator('article').count(),0);await page.getByLabel('Cuisine').selectOption('');await list.getByRole('heading',{name:'Mapped Korean Restaurant',exact:true}).waitFor();await page.goto(base+'/attractions');await list.getByRole('heading',{name:'Mapped Park',exact:true}).waitFor();assert.equal(await list.locator('article').count(),2);assert.equal(await page.getByLabel('Rating',{exact:true}).count(),0);assert.equal(await page.getByLabel('Admission',{exact:true}).count(),0);await list.getByRole('heading',{name:'Mapped Museum',exact:true}).waitFor();assert.equal(await list.getByRole('heading',{name:'Mapped Park',exact:true}).count(),1);await page.getByRole('button',{name:'Filters',exact:true}).click();await page.getByLabel('Sort by').selectOption('distance');assert.equal(await list.locator('article h3').first().getAttribute('aria-label'),'Mapped Park');await list.getByRole('button',{name:'Explore Mapped Museum',exact:true}).click();await page.getByRole('dialog',{name:'Mapped Museum'}).waitFor();assert.equal(await page.getByRole('dialog',{name:'Mapped Museum'}).getByText(/^(?:Free admission|Paid admission|🎟 Paid admission|Check admission)$/).count(),0);},{globalPlaces:true,noPhotoPlaces:true}));

test('QA Things to do 50 km range requests expanded provider data and excludes beyond radius',async()=>withPage(async page=>{await page.goto(base+'/attractions');const list=page.getByRole('region',{name:'Nearby places'});await list.getByRole('heading',{name:'Mapped Park',exact:true}).waitFor();assert.equal(await list.getByRole('heading',{name:'Mapped Distant Museum',exact:true}).count(),0);await page.getByRole('button',{name:'Filters',exact:true}).click();const range=page.getByLabel('Distance radius');assert.deepEqual(await range.locator('option').evaluateAll(options=>options.map(o=>o.value)),['10','20','30','40','50']);const request=page.waitForRequest(r=>r.url().includes('/api/discover?')&&new URL(r.url()).searchParams.get('radius')==='50');await range.selectOption('50');await request;await list.getByRole('heading',{name:'Mapped Distant Museum',exact:true}).waitFor();assert.equal(await list.getByRole('heading',{name:'Outside Radius',exact:true}).count(),0);await range.selectOption('10');await list.getByRole('heading',{name:'Mapped Park',exact:true}).waitFor();assert.equal(await list.getByRole('heading',{name:'Mapped Distant Museum',exact:true}).count(),0);},{globalPlaces:true,noPhotoPlaces:true}));

test('QA consistent details, directions and save row on photo and text cards across mobile and desktop',async()=>{for(const width of [390,1280])await withPage(async page=>{for(const [path,name] of [['/maps','QA Korean 1'],['/maps','QA No Photo'],['/attractions','QA Free Park']]){await page.goto(base+path);const card=page.getByRole('region',{name:'Nearby places'}).locator('article').filter({has:page.getByRole('heading',{name,exact:true})});const detail=card.getByRole('button',{name:'Explore '+name,exact:true});await detail.waitFor();assert.equal(await detail.count(),1);assert.equal((await detail.textContent()).trim(),'Details');const row=card.locator('.ww-food-actions');assert.equal(await row.getByRole('button',{name:'Explore '+name,exact:true}).count(),1);const directions=row.getByRole('link',{name:'Get directions to '+name,exact:true});assert.match(await directions.getAttribute('href'),/google\.com\/maps\/dir\/\?api=1&destination=/);const save=row.getByRole('button',{name:'Save '+name,exact:true});await detail.scrollIntoViewIfNeeded();await save.waitFor();const {a,b,c}=await row.evaluate(footer=>{const rect=selector=>{const r=footer.querySelector(selector).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};};return {a:rect('.ww-place-details-link'),b:rect('.ww-food-directions'),c:rect('.ww-save-button')};});assert.ok(a&&b&&c);assert.ok(Math.abs(a.y-b.y)<2&&Math.abs(a.y-c.y)<2,'Misaligned details and directions at '+path+' '+name+' '+width);assert.ok(a.width>0&&b.width>0&&a.height>=42&&b.height>=42&&c.height>=42);assert.ok(a.x+a.width<=b.x+1&&b.x+b.width<=c.x+1);assert.ok(Math.abs(a.width-b.width)<2&&Math.abs(a.width-c.width)<2,'Unequal card action widths');assert.equal(await card.locator('.ww-photo-cta').count(),0);await detail.click();const dialog=page.getByRole('dialog',{name});await dialog.waitFor();await dialog.getByRole('button',{name:'Save '+name,exact:true}).click();await dialog.getByRole('button',{name:'Unsave '+name,exact:true}).waitFor();await page.getByRole('button',{name:'Close place details'}).click();await dialog.waitFor({state:'hidden'});await card.getByRole('button',{name:'Unsave '+name,exact:true}).click();await save.waitFor();}},{globalPlaces:true,width});});

test('Pip clock works without AI and general questions still use the agent',async()=>withPage(async page=>{await page.goto(base);await page.getByRole('button',{name:'Ask Pip',exact:true}).click();const panel=page.getByRole('complementary',{name:'Pip travel assistant'});let requests=0;page.on('request',r=>{if(r.url().includes('/api/travel-agent'))requests++;});await panel.getByRole('textbox',{name:'Ask Pip'}).fill("what's the time now in melbourne");await panel.getByRole('button',{name:'Send',exact:true}).click();await panel.getByText(/It's \d{1,2}:\d{2}\s*[ap]m in Melbourne, Australia right now\./i).waitFor();assert.equal(requests,0);await panel.getByRole('textbox',{name:'Ask Pip'}).fill('What should I pack in Tokyo?');await panel.getByRole('button',{name:'Send',exact:true}).click();await panel.getByText('Pack a rain jacket for the test forecast.').waitFor();assert.equal(requests,1);}));

test('event and city attraction action grids keep Save aligned and usable at every width',async()=>{
 for(const width of [390,1280])await withPage(async page=>{
  const assertActionGrid=async row=>{
   const boxes=await row.locator(':scope > *').evaluateAll(nodes=>nodes.map(n=>{
    const {x,y,width:w,height:h}=n.getBoundingClientRect();return {x,y,w,h};
   }));
   const columns=width===390?2:4;
   assert.equal(boxes.length,4);
   for(const [index,box] of boxes.entries()){
    const first=boxes[index-index%columns],above=boxes[index-columns],previous=boxes[index-1];
    assert.ok(box.w>0&&box.h>=(width===390?44:38));
    assert.ok(Math.abs(box.w-boxes[0].w)<2&&Math.abs(box.h-boxes[0].h)<2);
    assert.ok(Math.abs(box.y-first.y)<2);
    if(index%columns)assert.ok(previous.x+previous.w<=box.x+1);
    if(above)assert.ok(above.y+above.h<=box.y+1&&Math.abs(above.x-box.x)<2);
   }
   assert.ok(await row.evaluate(el=>el.scrollWidth<=el.clientWidth+2));
  };
  await page.goto(base+'/events');
  const calendar=page.getByRole('region',{name:'Travel city monthly events calendar'});
  const event=calendar.getByRole('article').filter({hasText:'Free Festival'});
  const actions=event.getByRole('group',{name:'Event actions'});
  await actions.getByRole('button',{name:/^Save .* Free Festival$/}).waitFor();
  await assertActionGrid(actions);
  const limited=calendar.getByRole('article').filter({hasText:'Paid Exhibition'}).getByRole('group',{name:'Event actions'});
  assert.equal(await limited.getByRole('button',{name:'Website unavailable'}).isDisabled(),true);
  await assertActionGrid(limited);
  await actions.getByRole('button',{name:/^Save .* Free Festival$/}).click();
  await actions.getByRole('button',{name:/^Unsave .* Free Festival$/}).waitFor();
  const nearbyReads=[];
  page.on('request',request=>{
   const url=new URL(request.url()),query=url.searchParams,mode=query.get('mode');
   if(url.pathname==='/api/city-guide'&&(mode==='nearby'&&query.get('country')==='JP'||mode==='attractions'&&query.get('city')==='Yokohama'))nearbyReads.push(mode);
  });
  await page.getByLabel('Find event city').fill('Tokyo');
  await page.getByRole('button',{name:'Find city'}).click();
  await page.getByRole('button',{name:'Set travel city'}).click();
  await calendar.getByRole('heading',{name:/^Tokyo, Japan ·/}).waitFor();
  const nearby=calendar.getByRole('complementary',{name:'NEARBY CITY attractions'});
  // Nearby listings load on reaching this section, not while the user is
  // viewing the calendar above it.
  const nearbyHeading=nearby.getByRole('heading',{name:'Nearby City',exact:true});
  await nearbyHeading.waitFor();
  if(await nearbyHeading.evaluate(el=>el.getBoundingClientRect().top>=innerHeight))assert.deepEqual(nearbyReads,[],'below-fold nearby queries must not prefetch');
  await nearbyHeading.scrollIntoViewIfNeeded();
  assert.ok(await nearbyHeading.evaluate(el=>{const r=el.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight;}));
  const attraction=nearby.getByRole('article',{name:/^QA Attraction/}).first();
  const links=attraction.getByRole('group',{name:'Attraction links'});
  const nearbySave=links.getByRole('button',{name:/^Save QA Attraction/});
  await nearbySave.waitFor();
  assert.deepEqual([...new Set(nearbyReads)].sort(),['attractions','nearby'],'reaching the panel loads its real fixture-backed place and city requests');
  await nearbySave.scrollIntoViewIfNeeded();
  await assertActionGrid(links);
  await links.getByRole('button',{name:/^Save QA Attraction/}).click();
  await links.getByRole('button',{name:/^Unsave QA Attraction/}).waitFor();
 },{width});
});

test('compact discovery toolbar keeps search and filters usable on desktop and mobile',async()=>{for(const width of [390,1280])await withPage(async page=>{
 for(const [path,label,filter] of [['/maps','Food search and filters','Cuisine'],['/attractions','Explore search and filters','Distance radius']]){
 await page.goto(base+path);const toolbar=page.getByRole('region',{name:label});await toolbar.getByLabel('City or coordinates').waitFor();if(path==='/attractions'){const filters=toolbar.getByRole('button',{name:'Filters',exact:true});assert.equal(await toolbar.getByLabel('Distance radius').isVisible(),true);if(width===1280){const navHeight=(await toolbar.locator('.ww-atlas-nav').boundingBox()).height;assert.ok(navHeight<100,'Explore search and category rail exceeds 100px: '+navHeight);assert.equal(await page.locator('.ww-explore-map .ww-map-canvas').count(),0,'Denied location must not create a fake map');};await filters.click();}await toolbar.getByLabel(filter,{exact:true}).waitFor();await toolbar.getByLabel('Sort by',{exact:true}).waitFor();await toolbar.getByRole('button',{name:'Use my location',exact:true}).waitFor();
 const result=await toolbar.evaluate(el=>{const r=el.getBoundingClientRect();return {height:r.height-(el.querySelector('.ww-atlas-title')?.getBoundingClientRect().height||0),width:r.width,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth};});assert.ok(result.scrollWidth<=result.clientWidth+2,'Toolbar overflows '+path+' '+width);if(width===1280)assert.ok(result.height<(path==='/attractions'?310:240),'Desktop toolbar too tall '+path+': '+result.height);
 if(path==='/attractions')assert.ok(await toolbar.getByLabel("Match today's weather").count());
 }
 },{width,denied:true,globalPlaces:true});});

test('the single calendar switches days and months without a second date picker',async()=>withPage(async page=>{
 await page.route('**/api/events?*',route=>{const q=new URL(route.request().url()).searchParams,from=q.get('from'),to=q.get('to'),rows=Array.from({length:35},(_,i)=>({id:'first-'+i,title:'First day gig '+i,start:from,end:from,category:'Live music',cost:'free',url:'https://example.com/gig/'+i,source:'Fixture'}));rows.push({id:'later',title:'Later arts festival',start:to,end:to,category:'Arts',cost:'paid',url:'https://example.com/festival',source:'Fixture'});return route.fulfill({json:{events:rows,sources:['Fixture'],partial:false,total:rows.length,truncated:false}});});
 await page.goto(base+'/events');const region=page.getByRole('region',{name:'Travel city monthly events calendar'});
 await region.getByRole('heading',{name:'Today',exact:true}).waitFor();
 assert.equal(await page.getByLabel('Events from').count(),0);
 await region.getByRole('button',{name:/ · 35 listed events/}).click();
 await region.getByRole('heading',{name:'First day gig 0',exact:true}).waitFor();
 await region.locator('.ww-month-agenda-heading').getByText('35 events',{exact:true}).waitFor();
 await region.getByLabel('Filter events').selectOption('paid');
 await region.getByText('Showing 0 of 35 events',{exact:true}).waitFor();
 assert.equal(await region.locator('.ww-month-agenda-list li').count(),0);
 await region.getByLabel('Filter events').selectOption('free');
 await region.getByText('Showing 35 of 35 events',{exact:true}).waitFor();
 await region.getByLabel('Filter events').selectOption('all');
 await region.getByRole('heading',{name:'First day gig 34',exact:true}).scrollIntoViewIfNeeded();
 assert.equal(await region.getByRole('button',{name:'Next daily events'}).count(),0);
 await region.getByRole('button',{name:/ · 1 listed events/}).click();
 await region.getByRole('heading',{name:'Later arts festival'}).waitFor();
 const heading=region.getByRole('heading',{name:/^Melbourne, Australia ·/});const original=await heading.textContent();
 const monthControl=region.getByLabel('Event month',{exact:true});const oldMonth=await monthControl.inputValue();
 const next=new Date(oldMonth+'-01T12:00:00Z');next.setUTCMonth(next.getUTCMonth()+1);
 await monthControl.fill(next.toISOString().slice(0,7));
 assert.notEqual(await heading.textContent(),original);
 await region.getByRole('button',{name:'Previous event month'}).click();
 assert.equal(await monthControl.inputValue(),oldMonth);
 await region.getByRole('button',{name:'Next event month'}).click();
 assert.equal(await monthControl.inputValue(),next.toISOString().slice(0,7));
 await region.getByRole('button',{name:'Back to today',exact:true}).click();
 await region.getByRole('heading',{name:'Today',exact:true}).waitFor();
 assert.equal(await heading.textContent(),original);
}));

test('calendar keeps a busy day reachable without pagination and changes dates cleanly',async()=>{for(const width of [320,390,1024,1280])await withPage(async page=>{
 await page.route('**/api/events?*',route=>{const q=new URL(route.request().url()).searchParams,from=q.get('from'),to=q.get('to'),rows=Array.from({length:30},(_,i)=>({id:'day-'+i,title:'Daily gig '+i,start:from,end:from,category:'Live music',cost:i%2?'free':'paid',price:i%2?'':'AUD 10.95',venue:'Northcote Social Club',address:'301 High Street, Northcote VIC 3070, Melbourne, Australia',venueWebsite:'https://example.com/venue',caution:'Confirm the start time with the organiser.',url:'https://example.com/gig/'+i,source:'Fixture'}));rows.push({id:'last',title:'Last day festival',start:to,end:to,cost:'free',url:'https://example.com/festival',source:'Fixture'});return route.fulfill({json:{events:rows,sources:['Live Music Locator','Headliner'],partial:false}});});
 await page.goto(base+'/events');const cal=page.getByRole('region',{name:'Travel city monthly events calendar'});
 const pickerPanel=cal.locator('.ww-month-picker'),monthHeading=cal.getByRole('heading',{name:/^Melbourne, Australia ·/});
 const before=await pickerPanel.boundingBox(),monthTop=await monthHeading.boundingBox();
 assert.equal(await pickerPanel.getByRole('heading',{name:/^Melbourne, Australia ·/}).count(),0,'month title is outside the bordered calendar');
 assert.ok(before&&monthTop&&before.y-(monthTop.y+monthTop.height)>=17,'heading has more space before the calendar');
 const rowGap=await pickerPanel.locator('.ww-month-grid').evaluate(el=>parseFloat(getComputedStyle(el).rowGap));
 assert.ok(rowGap>=(width>850?12:10),'week rows have more breathing room');
 assert.ok(await pickerPanel.locator('.ww-month-weekday').evaluateAll(days=>days.every(day=>parseFloat(getComputedStyle(day).fontSize)>=13)));
 if(width>850){
 const month=await monthHeading.evaluate(el=>({top:el.getBoundingClientRect().top,width:el.clientWidth,content:el.scrollWidth,height:el.getBoundingClientRect().height,line:parseFloat(getComputedStyle(el).lineHeight)}));
 assert.ok(month.content<=month.width+1&&month.height<=month.line+1,'the full Melbourne calendar title fits on one line');
 }await cal.getByRole('button',{name:/ · 30 listed events/}).click();const list=cal.locator('.ww-month-agenda-list');assert.equal(await list.locator('li').count(),30);assert.equal(await cal.getByRole('button',{name:'Next daily events'}).count(),0);await cal.getByText('Daily gig 29',{exact:true}).scrollIntoViewIfNeeded();
 const actions=await list.locator('.ww-card-action-row').first().locator('a,button').evaluateAll(nodes=>nodes.map(node=>{const {width,height}=node.getBoundingClientRect();return {width,height}}));
 assert.ok(actions.length>=3&&actions.every(({height:h})=>width>850?h>=38&&h<44:h>=44),'compact on desktop without shrinking mobile tap targets');
 if(width>850)assert.ok(Math.max(...actions.map(a=>a.width))-Math.min(...actions.map(a=>a.width))<=1,'desktop actions keep equal widths');
 const meta=list.locator('.ww-agenda-meta').first();
 const [address,tags]=await Promise.all([meta.locator('.ww-event-location').boundingBox(),meta.locator('.ww-event-tags').boundingBox()]);
 assert.ok(address&&tags,'both address and tags belong to the same metadata block');
 if(width>850){
  const [headingSize,calendarSize]=await Promise.all([cal.locator('.ww-month-agenda-heading h3').evaluate(el=>getComputedStyle(el).fontSize),monthHeading.evaluate(el=>getComputedStyle(el).fontSize)]);
  assert.equal(headingSize,calendarSize,'both headings are the same size');
  const [buttons,dates]=await Promise.all([
   list.locator('.ww-card-action-row').first().boundingBox(),
   list.locator('.ww-event-listed-dates').first().boundingBox()
  ]);
  assert.ok(dates&&dates.y>=address.y+address.height-1,'listed dates follow the address');
  assert.ok(buttons&&buttons.y-(dates.y+dates.height)<=7,'actions sit directly after the listed dates');
 }
 if(width>850)assert.ok(tags.x>=address.x+address.width&&Math.abs(tags.y-address.y)<2,'even a long address has its tags on the right');
 else assert.ok(tags.y>=address.y+address.height,'tags naturally wrap beneath the metadata on narrow screens');
 const gig=list.locator('article').first();
 assert.equal(await gig.getByText('Confirm the start time with the organiser.').count(),0);
 await gig.getByRole('button',{name:'Details for Daily gig 0'}).click();
 await gig.getByText('Confirm the start time with the organiser.').waitFor();
 await gig.getByRole('button',{name:'Details for Daily gig 0'}).click();
 await gig.getByRole('button',{name:'Save Daily gig 0'}).click();
 await gig.getByRole('button',{name:'Unsave Daily gig 0'}).waitFor();
 assert.match(await gig.getByRole('link',{name:'Directions'}).getAttribute('href'),/google.com\/maps\/dir/);

 if(width>850){
 const picker=await cal.locator('.ww-month-picker').boundingBox(),note=await cal.locator('.ww-month-note').boundingBox();
 const dayHeights=await cal.locator('.ww-month-day').evaluateAll(days=>days.map(day=>day.getBoundingClientRect().height));
 const agenda=await cal.locator('.ww-month-agenda').boundingBox();
 assert.ok(dayHeights.every(height=>height>=60&&height<=65),'desktop dates have a slightly taller layout');
 assert.ok(Math.abs(before.height-picker.height)<=1,'a long agenda must not change the calendar height');
 const leftColumn=await cal.locator('.ww-month-left').boundingBox();
 assert.ok(agenda.x>=leftColumn.x+leftColumn.width-1&&Math.abs(leftColumn.y-agenda.y)<=1&&Math.abs(leftColumn.width-agenda.width)<=1,'calendar and agenda align side by side at equal widths on desktop');
 const credits=cal.locator('.ww-calendar-source-footer .ww-calendar-credits');
 const music=credits.getByRole('link',{name:'Live Music Locator'}),headliner=credits.getByRole('link',{name:'Events provided by Headliner.guide'});
 const [creditBox,musicBox,headlinerBox]=await Promise.all([credits.boundingBox(),music.boundingBox(),headliner.boundingBox()]);
 assert.ok(creditBox.y>=leftColumn.y+leftColumn.height&&creditBox.y-(leftColumn.y+leftColumn.height)<=32,'credits sit just below the outer calendar surface');
 assert.ok(headlinerBox.x>musicBox.x&&Math.abs(headlinerBox.y-musicBox.y)<=2,'credits are side by side on desktop');
 assert.equal(await cal.getByText(/Listings reflect available sources/).count(),0);
 assert.ok(note.y>=creditBox.y+creditBox.height-1,'monthly count follows the credits');
 assert.ok(note.x>=leftColumn.x-1&&note.x+note.width<=agenda.x+agenda.width+1,'source note stays below the paired layout and inside its bounds');
 }await capture(page,'calendar-busy-'+width);await cal.getByLabel('Filter events').selectOption('free');await cal.getByText('Daily gig 1',{exact:true}).waitFor();await cal.getByRole('button',{name:/ · 1 listed events/}).click();await cal.getByText('Last day festival',{exact:true}).waitFor();assert.equal(await list.locator('li').count(),1);assert.ok(await cal.evaluate(el=>el.scrollWidth<=el.clientWidth+2));const left=await cal.locator('.ww-month-left').boundingBox(),right=await cal.locator('.ww-month-agenda').boundingBox();assert.ok(Math.abs(right.width-left.width)<=1);if(width>850)assert.ok(right.x>=left.x+left.width-1&&Math.abs(right.y-left.y)<=1);else assert.ok(right.y>=left.y+left.height-1&&Math.abs(right.x-left.x)<=1);await capture(page,'calendar-compact-'+width);
 },{width});});

test('monthly calendar ignores legacy favorite city and retains travel city and saved events',async()=>withPage(async page=>{
 await page.addInitScript(()=>{const key='wanderwhiz.event.destination.v1';if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({favorite:{name:'Dalian',country:'CN',zone:'Asia/Shanghai',lat:38.914,lng:121.6147}}));});
 const requested=[];
 await page.route('**/api/events?*',route=>{const q=new URL(route.request().url()).searchParams,city=q.get('city'),from=q.get('from'),to=q.get('to');requested.push({city,zone:q.get('zone'),from,to});return route.fulfill({json:{events:[{id:city+'-calendar',title:city+' calendar event',start:from,end:to,category:'Arts',cost:'free',venue:city+' hall',url:'https://example.com/'+encodeURIComponent(city),source:'Fixture'}],sources:['Fixture'],partial:false}});});
 await page.goto(base+'/events');
 const cal=page.getByRole('region',{name:'Travel city monthly events calendar'});
 async function travel(name){await page.getByLabel('Find event city').fill(name);await page.getByRole('button',{name:'Find city'}).click();await page.getByRole('button',{name:'Set travel city'}).click();await cal.getByRole('heading',{name:new RegExp('^'+name+', '+(name==='Tokyo'?'Japan':'Australia')+' ·')}).waitFor();await cal.getByText(name+' calendar event',{exact:true}).waitFor();}
 await travel('Melbourne');assert.equal(await cal.locator('.ww-month-guide').count(),0);
 await travel('Tokyo');assert.equal(await cal.getByText('Melbourne calendar event',{exact:true}).count(),0);assert.ok(requested.some(r=>r.city==='Tokyo'&&r.zone==='Asia/Tokyo'&&r.from.endsWith('-01')));await cal.getByRole('link',{name:'Official Tokyo calendar'}).waitFor();await cal.getByRole('button',{name:'Save Tokyo calendar event'}).click();await cal.getByRole('button',{name:'Unsave Tokyo calendar event'}).waitFor();
 assert.equal(await page.getByText('Your favorite city',{exact:true}).count(),0);
 await page.waitForFunction(()=>{const prefs=JSON.parse(localStorage.getItem('wanderwhiz.event.destination.v1')||'null');return prefs?.primary?.name==='Tokyo'&&prefs?.favorite?.name==='Dalian';});
 await page.reload();await cal.getByRole('heading',{name:/^Tokyo, Japan ·/}).waitFor();await cal.getByText('Tokyo calendar event',{exact:true}).waitFor();await cal.getByRole('button',{name:'Unsave Tokyo calendar event'}).waitFor();
 },{denied:true}));

test('Weather defaults to allowed location and lets the traveller pick another destination',async()=>withPage(async page=>{
 await page.goto(base+'/weather');
 await page.getByRole('heading',{name:'Melbourne',exact:true}).waitFor();
 await page.getByLabel('City or coordinates').fill('35.68,139.69');
 await page.getByRole('button',{name:'Search',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('.ww-weather-hero h2')?.textContent.includes('35.68'));
 assert.equal(await page.getByRole('heading',{name:'Melbourne',exact:true}).count(),0);
}));

test('Weather offers an explicit fallback when permission is denied',async()=>withPage(async page=>{
 await page.goto(base+'/weather');
 await page.getByText('Location unavailable. Search for a city instead.').waitFor();
 await page.getByRole('heading',{name:'Choose a city',exact:true}).waitFor();
 assert.equal(await page.getByRole('heading',{name:'Melbourne, Australia',exact:true}).count(),0);
},{denied:true}));

test('Weather ignores an initial geolocation result that arrives after a city search',async()=>withPage(async page=>{
 await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:success=>{window.releaseTestLocation=()=>success({coords:{latitude:-37.81,longitude:144.96}});}}}));
 await page.goto(base+'/weather');await page.waitForFunction(()=>typeof window.releaseTestLocation==='function');
 await page.getByLabel('City or coordinates').fill('35.68,139.69');
 await page.getByRole('button',{name:'Search',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('.ww-weather-hero h2')?.textContent.includes('35.68'));
 await page.evaluate(()=>window.releaseTestLocation());
 assert.match(await page.locator('.ww-weather-hero h2').textContent(),/35\.68/);
}));

test('My Trip selects the detected currency in Japan, China and Russia and honors a manual choice after reload',async()=>withPage(async page=>{
 const tracker=page.getByRole('region',{name:'Daily log'});
 for(const [latitude,longitude,currency] of [[35.68,139.69,'JPY'],[39.90,116.40,'CNY'],[55.75,37.61,'RUB']]){
  await page.context().setGeolocation({latitude,longitude});
  await page.goto(base+'/trip#trip-spending');
  await tracker.getByRole('button',{name:/Use local currency/}).click();
  await tracker.getByText('Local currency: '+currency+'.',{exact:true}).waitFor();
  assert.equal(await tracker.getByLabel('Budget currency').inputValue(),currency);
 }
 await tracker.getByLabel('Budget currency').selectOption('AUD');
 await page.reload();
 assert.equal(await tracker.getByLabel('Budget currency').inputValue(),'AUD');
 assert.equal(await tracker.getByLabel('Expense currency').inputValue(),'RUB');
 await tracker.getByRole('button',{name:/Use local currency/}).click();
 await tracker.getByText('Local currency: RUB.',{exact:true}).waitFor();
 assert.equal(await tracker.getByLabel('Budget currency').inputValue(),'RUB');
},{freshLocation:true}));

test('My Trip does not assume AUD when the location lookup is unavailable',async()=>withPage(async page=>{
 await page.route('**/api/trip-location*',route=>route.fulfill({status:503,json:{message:'Location unavailable'}}));
 await page.goto(base+'/trip#trip-spending');
 const tracker=page.getByRole('region',{name:'Daily log'});
 await tracker.getByRole('button',{name:/Use local currency/}).click();
 await tracker.getByText(/Could not detect your local currency/).waitFor();
 assert.equal(await tracker.getByLabel('Budget currency').inputValue(),'');
 assert.equal(await tracker.getByLabel('Expense currency').inputValue(),'');
 await tracker.getByRole('button',{name:'Add expense'}).click();
 await tracker.getByRole('alert').filter({hasText:'Choose the currency on your receipt.'}).waitFor();
 await tracker.getByLabel('Budget currency').selectOption('JPY');
 assert.equal(await tracker.getByLabel('Expense currency').inputValue(),'');
 await tracker.getByLabel('Expense currency').selectOption('JPY');
 assert.equal(await tracker.getByLabel('Expense currency').getAttribute('aria-invalid'),'false');
},{denied:true}));

test('navigation groups travel discovery before reference tools and My Trip',async()=>withPage(async page=>{
 await page.goto(base);
 await page.getByRole('button',{name:'Open navigation'}).click();
 const links=await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link').allTextContents();
 assert.deepEqual(links,['Home','Explore','Agenda','Travel Essentials','My trip']);
},{width:390}));

test('Currency opens from normal desktop navigation without overflowing',async()=>withPage(async page=>{
 await page.goto(base);
 const menu=page.getByRole('navigation',{name:'Main navigation'});
 await menu.getByRole('link',{name:'Travel Essentials',exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 await menu.getByRole('link',{name:'Travel Essentials',exact:true}).click();
 const tools=page.getByRole('navigation',{name:'Travel Essentials tools'});
 await tools.getByRole('link',{name:'Currency',exact:true}).focus();await tools.getByRole('link',{name:'Currency',exact:true}).click();
 await page.waitForURL('**/travel-essentials/currency');
 assert.equal(await tools.getByRole('link',{name:'Currency',exact:true}).getAttribute('aria-current'),'page');
},{width:900}));


test('catalogue outage fallback stays visible and marked as previously checked',async()=>withPage(async page=>{
 await page.route('**/api/discover?*',route=>route.fulfill({json:{stale:true,retrievedAt:'2026-12-12T10:00:00Z',places:[{id:'fallback-park',name:'Fallback Park',kind:'park',latitude:-37.81,longitude:144.96}]}}));
 await page.goto(base+'/attractions');
 const places=page.getByRole('region',{name:'Nearby places'});
 await places.getByRole('heading',{name:'Fallback Park',exact:true}).waitFor();
 await places.getByText(/Showing previously checked places/).waitFor();
 await page.route('**/api/events?*',route=>{
  const from=new URL(route.request().url()).searchParams.get('from');
  return route.fulfill({json:{stale:true,partial:true,sources:['Ticket Fairy'],staleSources:['Joino'],retrievedAt:'2026-12-12T10:00:00Z',events:[{id:'fallback-event',title:'Fallback Event',start:from,end:from}]}});
 });
 await page.goto(base+'/events');
 const events=page.getByRole('region',{name:'Travel city monthly events calendar'});
 await events.getByText(/Showing previously checked events from Joino/).waitFor();
 await events.getByText(/Checked sources: Ticket Fairy/).waitFor();
}));

test('a partial empty Events response does not claim zero events',async()=>withPage(async page=>{
 await page.goto(base+'/events');
 const col=page.getByRole('region',{name:'Travel city monthly events calendar'});
 await col.getByText('Coverage incomplete. No listings were verified in this check.',{exact:false}).waitFor();
 await col.getByText('No verified listings for today.',{exact:true}).waitFor();
 assert.equal(await col.getByText(/0 listings this month|^0 events$/).count(),0);
 assert.ok(await col.getByRole('button',{name:/coverage incomplete$/}).count()>0);
},{partialEvents:true,mobile:true}));

for(const width of [390,1280])test('Explore omits third-party photos and credits in cards and details at '+width,async()=>withPage(async page=>{
 const photoRequests=[];
 page.on('request',request=>{if(/example\.com\/(explore-credited|qa-real|qa-broken)\.gif/.test(request.url()))photoRequests.push(request.url());});
 for(const [path,name] of [['/attractions','QA Free Park'],['/attractions?view=food','QA Korean 1']]){
  await page.goto(base+path);
  const list=page.getByRole('region',{name:'Nearby places'});
  const card=list.locator('article').filter({has:page.getByRole('heading',{name,exact:true})});
  await card.scrollIntoViewIfNeeded();
  await page.locator('.leaflet-overlay-pane path').first().waitFor();
  assert.equal(await list.locator('img,.ww-guide-photo,.ww-illustrated-photo').count(),0);
  await card.getByRole('button',{name:'Explore '+name,exact:true}).click();
  const dialog=page.getByRole('dialog',{name,exact:true});
  await dialog.waitFor();
  assert.equal(await dialog.locator('img,figcaption').count(),0);
  assert.equal(await dialog.getByText(/QA credited photographer|CC BY 4.0/).count(),0);
  assert.match(await dialog.getByRole('link',{name:'Get directions to '+name}).getAttribute('href'),/destination=/);
  await dialog.getByRole('button',{name:'Save '+name,exact:true}).click();
  await dialog.getByRole('button',{name:'Unsave '+name,exact:true}).waitFor();
  await dialog.getByRole('button',{name:'Close place details'}).click();
  await card.getByRole('button',{name:'Unsave '+name,exact:true}).waitFor();
 }
 assert.deepEqual(photoRequests,[]);
},{globalPlaces:true,width}));

test('Agenda month controls stay separate on narrow screens and inline Pip leaves every date tappable',async()=>{
 for(const width of [320,390,760,1280])await withPage(async page=>{
  await page.addInitScript(()=>localStorage.setItem('wanderwhiz.pip.v2',JSON.stringify({dock:'float',launcher:{x:130,y:652}})));
  await page.goto(base+'/events');
  const calendar=page.getByRole('region',{name:'Travel city monthly events calendar'});
  const month=calendar.getByLabel('Event month',{exact:true});
  const prev=calendar.getByRole('button',{name:'Previous event month',exact:true});
  const next=calendar.getByRole('button',{name:'Next event month',exact:true});
  await month.waitFor();
  // Read all three boxes in one frame; the responsive layout can still move during load.
  const [a,b,c]=await month.evaluate(input=>{
   const controls=input.closest('.ww-event-month-jump');
   return Array.from(controls.querySelectorAll('button,input'),el=>({...el.getBoundingClientRect().toJSON(),layoutHeight:el.offsetHeight}));
  });
  assert.ok(a.x+a.width+4<=b.x&&b.x+b.width+4<=c.x,'month controls must not touch at '+width+'px');
  assert.ok([a,b,c].every(r=>r.layoutHeight>=44&&Math.abs(r.y-a.y)<=1&&Math.abs(r.height-a.height)<=1),'all month controls align at '+width+'px: '+JSON.stringify([a,b,c]));
  const initial=await month.inputValue();
  await next.click();assert.notEqual(await month.inputValue(),initial);
  await prev.click();assert.equal(await month.inputValue(),initial);
  const floating=page.locator('.pip-launch'), inline=page.getByRole('button',{name:'Ask Pip',exact:true});
  assert.equal(await floating.isVisible(),width>760);
  if(width<=760){
   const date=calendar.locator('button.ww-month-day').last();
   await date.click();assert.equal(await date.getAttribute('aria-pressed'),'true');
   assert.equal(await inline.evaluate(el=>el.closest('header')?.classList.contains('ww-heading')),true);
   await inline.click();
   const chat=page.getByRole('complementary',{name:'Pip travel assistant'});
   await chat.getByRole('button',{name:'Minimise Pip'}).click();
   await page.waitForFunction(()=>document.activeElement?.classList.contains('ww-agenda-pip'));
   assert.equal(await floating.isVisible(),false);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   if(width===390){
    await calendar.scrollIntoViewIfNeeded();
    await capture(page,'agenda-mobile-month-controls');
   }
  }
 },{width});
});
