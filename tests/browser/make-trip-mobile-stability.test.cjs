const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium,webkit,devices}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Isolated localhost only.');
const storage='wander.pip.itineraries.v1',date='2031-08-19';
const source='https://geocoding-api.open-meteo.com';
const destinationRow={id:2907911,name:'Heidelberg',admin1:'Baden-Württemberg',country:'Germany',country_code:'DE',latitude:49.3988,longitude:8.6724,timezone:'Europe/Berlin'};
const originCity={name:'Lyon, Auvergne-Rhône-Alpes, France',country:'FR',zone:'Europe/Paris',region:'Auvergne-Rhône-Alpes',providerId:'geonames:2996944',lat:45.75,lng:4.85};
const maybeResponse=async(route,json)=>{try{await route.fulfill({json});}catch{/* The stale lookup may already be aborted by the input. */}};
const engineNames=(process.env.MAKE_TRIP_TEST_BROWSERS||'chromium,webkit').split(',');
for(const engine of engineNames){
 const browserType={chromium,webkit}[engine];if(!browserType)throw Error('Unknown browser '+engine);
 async function fixture(t,mode,lookup){
  const browser=await browserType.launch();t.after(()=>browser.close());
  const context=await browser.newContext({...devices['iPhone 13'],viewport:{width:390,height:844},timezoneId:'Australia/Melbourne'});
  const page=await context.newPage(),errors=[],oldAssets=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(({mode,key})=>{
   // This is synthetic, local test state, not actual user/device data.
   window.__locationRequests=[];
   Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(ok,fail){
    if(mode==='denied')fail({code:1});
    else window.__locationRequests.push(()=>ok({coords:{latitude:45.75,longitude:4.85}}));
   }}});
   // Removable optional browser observation APIs cannot be a precondition
   // for displaying an autocomplete list.
   if(mode==='denied')Object.defineProperty(window,'ResizeObserver',{configurable:true,value:undefined});
   const raw=Storage.prototype.getItem;
   window.__tripReads=0;
   Storage.prototype.getItem=function(name){if(name===key)window.__tripReads++;return raw.call(this,name);};
  },{mode,key:storage});
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   // Reproduce the exact first-typing failure against the old lazy chunk.
   // The fixed app must never request it on typing.
   if(/CitySuggestionList\..*\.chunk\.js$/.test(url.pathname)){oldAssets.push(url.pathname);return route.abort();}
   if(url.origin===source)return lookup?lookup(route,url):route.abort();
   if(url.origin!==new URL(base).origin)return route.abort();
   if(url.pathname==='/api/city-guide')return route.fulfill({json:{city:originCity,places:[],cities:[]}});
   if(url.pathname.startsWith('/api/'))return route.fulfill({json:{places:[],events:[],holidays:[]}});
   return route.continue();
  });
  await page.goto(base+'/trip');
  await page.getByRole('link',{name:'Make a trip',exact:true}).click();
  const form=page.getByRole('form',{name:'Create a starter itinerary'});
  const departure=form.getByLabel('Departure city',{exact:true}),destination=form.getByLabel('Destination',{exact:true});
  const readPlans=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]'),storage);
  function assertHealthy(){
   assert.deepEqual(errors,[]);
   assert.deepEqual(oldAssets,[],'city suggestions must not need a second JS chunk');
  }
  async function save(){
   await form.getByRole('button',{name:'Review trip',exact:true}).click();
   const review=page.getByRole('region',{name:'Review your trip'});
   await review.getByRole('button',{name:'Save to My Trip',exact:true}).click();
   await page.waitForURL('**/trip/pip/*');
   return (await readPlans())[0];
  }
  return {page,form,departure,destination,assertHealthy,save,readPlans};
 }
 test('mobile '+engine+': pending location and rapid destination searches preserve verified city metadata after save/reopen',async t=>{
  let staleStarted=false;
  const {page,form,departure,destination,assertHealthy,save,readPlans}=await fixture(t,'pending',async(route,url)=>{
   const q=url.searchParams.get('name');
   if(q==='Augsburg'){staleStarted=true;await new Promise(r=>setTimeout(r,1000));return maybeResponse(route,{results:[{...destinationRow,id:2954172,name:'Augsburg',admin1:'Bavaria',latitude:48.37,longitude:10.898}]});}
   if(q==='Heidelberg')return maybeResponse(route,{results:[destinationRow]});
   return maybeResponse(route,{results:[]});
  });
  await form.getByRole('button',{name:'Use my current city'}).tap();
  await destination.fill('Augsburg');
  await page.waitForFunction(()=>document.activeElement?.id==='starter-destination');
  for(let i=0;i<100&&!staleStarted;i++)await new Promise(r=>setTimeout(r,20));
  assert.equal(staleStarted,true);
  await destination.fill('Heidelberg');
  await page.evaluate(()=>window.__locationRequests.shift()?.());
  await form.getByText('Departure city set. You can change it.').waitFor();
  assert.equal(await departure.inputValue(),originCity.name);
  assert.equal(await destination.inputValue(),'Heidelberg');
  await form.getByRole('option',{name:'Heidelberg, Baden-Württemberg, Germany',exact:true}).tap();
  await form.getByLabel('Start date',{exact:true}).fill(date);
  await form.getByLabel('Days',{exact:true}).fill('2');
  const plan=await save();
  assert.equal(plan.destination,'Heidelberg, Baden-Württemberg, Germany');
  assert.equal(plan.departureCity,originCity.name);
  assert.equal(plan.destinationCity?.providerId,'geonames:2907911');
  assert.equal(plan.destinationCity?.country,'DE');assert.equal(plan.destinationCity?.zone,'Europe/Berlin');
  assert.equal(plan.destinationCity?.lat,destinationRow.latitude);assert.equal(plan.destinationCity?.lng,destinationRow.longitude);
  assert.equal(plan.departureLocation?.providerId,originCity.providerId);assert.equal(plan.departureLocation?.zone,originCity.zone);
  assert.equal(plan.days.length,2);assert.equal(plan.startDate,date);
  await page.reload();
  assert.equal((await readPlans()).length,1);assert.deepEqual((await readPlans())[0],plan);
  await page.getByRole('heading',{name:/Heidelberg/}).first().waitFor();
  assertHealthy();
 });
 test('mobile '+engine+': denied location, optional observer unavailable and offline city search never remove the manual form',async t=>{
  const {page,form,departure,destination,assertHealthy,save}=await fixture(t,'denied');
  await departure.fill('Sydney, Australia');
  await form.getByRole('button',{name:'Use my current city'}).tap();
  await form.getByText('Couldn’t find your city. Enter your departure city.').waitFor();
  assert.equal(await departure.inputValue(),'Sydney, Australia');
  await destination.fill('Tok');
  await form.getByRole('option',{name:'Tokyo, Japan',exact:true}).waitFor();
  await destination.fill('Luang Prabang, Laos');
  await form.getByText('Suggestions unavailable. Enter city and country.').waitFor();
  await form.getByLabel('Start date',{exact:true}).fill(date);
  await form.getByText('Optional trip details',{exact:true}).tap();
  await form.getByLabel('Where you’re staying (optional)').fill('Manual stay');
  await form.getByLabel('Days',{exact:true}).fill('3');
  assert.equal(await departure.inputValue(),'Sydney, Australia');
  assert.equal(await destination.inputValue(),'Luang Prabang, Laos');
  const plan=await save();
  assert.equal(plan.destination,'Luang Prabang, Laos');assert.equal(plan.departureCity,'Sydney, Australia');
  assert.equal(plan.accommodation,'Manual stay');assert.equal(plan.days.length,3);
  assertHealthy();
 });
 test('mobile '+engine+': silent location, city-provider timeout and empty results still allow manual planning',async t=>{
  // Deliberately leave one synthetic request unresolved until the app
  // deadline cancels it. Do not hit any provider or simulate a real charge.
  let pendingLookup;
  const {page,form,departure,destination,save,assertHealthy}=await fixture(t,'pending',(route,url)=>{
   if(url.searchParams.get('name')==='Unknown city'){pendingLookup=route;return;}
   return maybeResponse(route,{results:[]});
  });
  await page.clock.install();
  await form.getByRole('button',{name:'Use my current city'}).tap();
  await page.clock.fastForward(18_100);
  await form.getByText('Couldn’t find your city. Enter your departure city.').waitFor();
  await departure.fill('Sydney, Australia');
  await destination.fill('Unknown city');
  await page.clock.runFor(350);
  for(let i=0;i<100&&!pendingLookup;i++)await new Promise(r=>setTimeout(r,20));
  assert.ok(pendingLookup);
  await page.clock.fastForward(4500);
  await form.getByText('Suggestions unavailable. Enter city and country.').waitFor();
  await maybeResponse(pendingLookup,{results:[destinationRow]});
  await destination.fill('Luang Prabang, Laos');
  await form.getByText('No matches. Enter a city and country manually.').last().waitFor();
  await page.evaluate(()=>window.__locationRequests.shift()?.());
  assert.equal(await departure.inputValue(),'Sydney, Australia');
  await form.getByLabel('Start date',{exact:true}).fill(date);
  const plan=await save();assert.equal(plan.destination,'Luang Prabang, Laos');
  assertHealthy();
 });
 test('mobile '+engine+': late location results cannot overwrite a manual selection; typing does not read saved plans repeatedly',async t=>{
  const {page,form,departure,destination,assertHealthy,save}=await fixture(t,'pending');
  await form.getByRole('button',{name:'Use my current city'}).tap();
  await departure.fill('Dal');
  await form.getByRole('option',{name:'Dalian, China',exact:true}).tap();
  await page.evaluate(()=>window.__locationRequests.shift()?.());
  assert.equal(await departure.inputValue(),'Dalian, China');
  // Snapshot the storage-read count before editing. Other independent UI
  // listeners may occasionally refresh; a keystroke is not allowed to
  // re-parse the entire saved plan store for every field change.
  await destination.focus();
  const before=await page.evaluate(()=>window.__tripReads);
  for(const value of ['T','To','Tok','Tokyo','Tokyo,','Tokyo, J','Tokyo, Ja','Tokyo, Japan','Melbourne','Tokyo']){
   await destination.fill(value);
  }
  assert.ok((await page.evaluate(()=>window.__tripReads))-before<=2,'typing should use the validated My Trip snapshot');
  await form.getByRole('option',{name:'Tokyo, Japan',exact:true}).tap();
  const plan=await save();
  assert.equal(plan.departureCity,'Dalian, China');assert.equal(plan.departureLocation?.country,'CN');
  assert.equal(plan.destination,'Tokyo, Japan');assert.equal(plan.destinationCity?.country,'JP');
  assertHealthy();
 });
}
