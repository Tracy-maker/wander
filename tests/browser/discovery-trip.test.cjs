const {revealReceiptDetails}=require('./receipt-details.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');

const tokyo=[35.68,139.77],melbourne=[-37.81,144.96];
const plans=[
 {id:'fixture-tokyo',destination:'Tokyo, Japan',currency:'JPY',source:'manual',budget:0,name:'Pacific holiday',startDate:'2026-12-17',
  days:[{id:'tokyo-1',items:[]},{id:'tokyo-2',items:[]},{id:'tokyo-3',items:[]}]},
 {id:'fixture-melbourne',destination:'Melbourne',currency:'AUD',source:'manual',budget:0,name:'Weekend out',startDate:'2026-12-17',
  days:[{id:'melbourne-1',items:[]},{id:'melbourne-2',items:[]}]}
];
const clockPreferences={
 home:{name:'Osaka',zone:'Asia/Tokyo',lat:34.69,lng:135.5},
 favorites:[{name:'London',zone:'Europe/London',lat:51.51,lng:-0.13},{name:'Paris',zone:'Europe/Paris',lat:48.86,lng:2.35},{name:'New York',zone:'America/New_York',lat:40.71,lng:-74.01}]
};
const weather={timezone:'Asia/Tokyo',current:{time:'2026-12-12T17:00',temperature_2m:19,apparent_temperature:18,weather_code:0,is_day:1},
 daily:{time:['2026-12-12','2026-12-17'],temperature_2m_max:[21,8],temperature_2m_min:[14,2],precipitation_probability_max:[0,80],weather_code:[0,61],uv_index_max:[0,0]}};
async function setup(t,mobile=false,initialPlans=plans,withRain=false,clockState=clockPreferences){
 const browser=await chromium.launch();
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1280,height:900},timezoneId:'Australia/Melbourne'});
 await page.clock.setFixedTime(new Date('2026-12-12T08:00:00Z'));
 page.setDefaultTimeout(12000);
 await page.addInitScript(({plans,melbourne,clockPreferences})=>{
  if(!localStorage.getItem('wander.pip.itineraries.v1'))localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify(plans));
  localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({manual:true,primary:{name:'Melbourne',zone:'Australia/Melbourne',lat:melbourne[0],lng:melbourne[1],country:'AU'}}));
  localStorage.setItem('wanderwhiz.clock.preferences.v1',JSON.stringify(clockPreferences));
  Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(){window.unexpectedDeviceLookup=true;}}});
 },{plans:initialPlans,melbourne,clockPreferences:clockState});
 const probes={events:[],weather:[],weatherPlaces:[]};
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='api.open-meteo.com'){
   const lat=url.searchParams.get('latitude'),lng=url.searchParams.get('longitude');
   probes.weather.push(lat);
   probes.weatherPlaces.push({lat:Number(lat),lng:Number(lng)});
   return route.fulfill({json:withRain?weather:{...weather,daily:{...weather.daily,weather_code:[0,0],precipitation_probability_max:[0,0]}}});
  }
  if(url.origin!==new URL(base).origin)return route.abort();
  if(url.pathname==='/api/discover')return route.fulfill({json:{places:[{id:'tested-park',name:'Tokyo Trip Garden',latitude:35.69,longitude:139.745,kind:'park',source:'OpenStreetMap'}]}});
  if(url.pathname==='/api/city-guide'){const mode=url.searchParams.get('mode');return route.fulfill({json:mode==='nearby'?{cities:[]}:{places:[]}});}
  if(url.pathname==='/api/events'){
   probes.events.push(url.searchParams.get('city'));
   return route.fulfill({json:{retrievedAt:'2026-12-12T08:00:00Z',sources:['joino'],events:[{id:'tested-event',title:'Tokyo Trip Exhibition',start:'2026-12-17',end:'2026-12-19',listedDates:['2026-12-17','2026-12-19'],cost:'unknown',venue:'Exhibition venue',url:'https://example.test/event',venueWebsite:'https://example.test/venue'}]}});
  }
  return route.continue();
 });
 return {page,probes};
}
const runWithTrip=(path,date)=>path+'?'+new URLSearchParams({destination:'Tokyo',lat:String(tokyo[0]),lng:String(tokyo[1]),trip:plans[0].id,date});

test('mobile Explore dialog does not touch a plan until an explicit schedule selection',async t=>{
 const {page}=await setup(t,true);
 await page.goto(base+runWithTrip('/attractions','2026-12-18'));
 await page.getByText('Distances are straight-line. Use Directions for travel routes.').waitFor();
 await page.getByRole('button',{name:'Explore Tokyo Trip Garden',exact:true}).click();
 const details=page.getByRole('dialog',{name:'Tokyo Trip Garden'});
 await details.getByText(/Add to trip lets you choose a day.*Save keeps the place in Favorites without adding it to your plan/).waitFor();
 const stored=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1')));
 await details.getByRole('button',{name:'Save Tokyo Trip Garden',exact:true}).click();
 await details.getByRole('button',{name:'Unsave Tokyo Trip Garden',exact:true}).waitFor();
 assert.deepEqual(await stored(),plans,'saving to Favorites does not schedule an Explore place');
 await details.getByRole('button',{name:'Add Tokyo Trip Garden to a trip'}).click();
 const dialog=page.getByRole('dialog',{name:'Add to a trip'});
 assert.equal(await dialog.getByLabel('Trip and day').locator('option:checked').textContent(),'Pacific holiday · 2026-12-18');
 assert.equal(await dialog.getByRole('option',{name:/Weekend out/}).count(),0);
 assert.deepEqual(await stored(),plans);
 await dialog.getByRole('button',{name:'Add to day',exact:true}).click();
 await dialog.getByRole('status').getByText('Added to Pacific holiday · 2026-12-18.').waitFor();
 const after=await stored();
 assert.deepEqual(after[1],plans[1]);
 assert.equal(after[0].days[0].items.length,0);
 assert.equal(after[0].days[1].items[0].title,'Tokyo Trip Garden');
 await dialog.getByRole('link',{name:'Open this day'}).click();
 await page.waitForURL('**/trip/pip/fixture-tokyo?date=2026-12-18');
 await page.getByRole('region',{name:'Itinerary',exact:true}).getByRole('heading',{name:'Tokyo Trip Garden',exact:true}).waitFor();
});

test('Events only saves favorites, which My Trip can add on the correct date and city',async t=>{
 // Keep this scenario on event-date availability; another test exercises shared arrival dates.
 const eventPlans=[plans[0],{...plans[1],startDate:'2026-12-22'}];
 const {page,probes}=await setup(t,false,eventPlans);
 await page.goto(base+runWithTrip('/events','2026-12-18'));
 const calendar=page.getByRole('region',{name:'Travel city monthly events calendar'});
 await calendar.getByText(/No verified listings for (?:today|this date)/).waitFor();
 assert.deepEqual([...new Set(probes.events)],['Tokyo']);
 assert.equal(await calendar.getByText(/Listings checked/).count(),1);
 await calendar.getByRole('button',{name:'2026-12-17 · 1 listed events'}).click();
 const card=calendar.getByRole('article').filter({has:page.getByRole('heading',{name:'Tokyo Trip Exhibition',exact:true})});
 const actions=card.getByRole('group',{name:'Event actions'});
 await card.getByText('Listed dates: 17 Dec 2026, 19 Dec 2026',{exact:true}).waitFor();
 assert.equal(await actions.locator(':scope > :is(a,button)').count(),4);
 const addFromEvents=card.getByRole('button',{name:/Add to trip|Add .* to a trip/i});
 assert.equal(await addFromEvents.count(),0);
 const details=actions.getByRole('button',{name:'Details for Tokyo Trip Exhibition',exact:true});
 assert.equal(await details.getAttribute('aria-expanded'),'false');
 const savedPlans=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1')));
 await actions.getByRole('button',{name:'Save Tokyo Trip Exhibition',exact:true}).click();
 await actions.getByRole('button',{name:'Unsave Tokyo Trip Exhibition',exact:true}).waitFor();
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')||'{}').saved?.some(item=>item.name==='Tokyo Trip Exhibition'));
 assert.deepEqual(await savedPlans(),eventPlans,'saving to Favorites never adds a stop');
 await calendar.locator('.ww-calendar-nearby').waitFor();
 const geometry=()=>calendar.locator('.ww-month-layout').evaluate(grid=>{
  const area=selector=>grid.querySelector(selector).getBoundingClientRect();
  const calendar=area('.ww-month-left'),agenda=area('.ww-month-agenda'),nearby=area('.ww-calendar-nearby');
  return {calendarLeft:calendar.left,calendarRight:calendar.right,agendaLeft:agenda.left,agendaRight:agenda.right,agendaTop:agenda.top,
   calendarBottom:calendar.bottom,agendaBottom:agenda.bottom,nearbyLeft:nearby.left,nearbyRight:nearby.right,nearbyTop:nearby.top};
 });
 await page.setViewportSize({width:1280,height:900});
 const desktop=await geometry();
 assert.ok(desktop.agendaLeft>=desktop.calendarRight,'desktop shows the selected day beside the calendar');
 assert.ok(desktop.nearbyTop>=Math.max(desktop.calendarBottom,desktop.agendaBottom),'Nearby City stays below both columns');
 assert.ok(Math.abs(desktop.nearbyLeft-desktop.calendarLeft)<2&&Math.abs(desktop.nearbyRight-desktop.agendaRight)<2,'Nearby City spans the width of the calendar and selected day');
 await page.setViewportSize({width:390,height:844});
 const mobile=await geometry();
 assert.ok(mobile.agendaTop>=mobile.calendarBottom,'mobile places results after the calendar');
 assert.ok(mobile.nearbyTop>=mobile.agendaBottom,'mobile places Nearby City after results');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await details.click();
 assert.equal(await details.getAttribute('aria-expanded'),'true');
 assert.equal(await card.getByRole('link',{name:'View event details',exact:true}).getAttribute('href'),'https://example.test/event');
 assert.equal(await addFromEvents.count(),0,'Details does not offer a separate trip action');
 assert.deepEqual(await savedPlans(),eventPlans,'opening event details does not change the trip');
 await page.goto(base+'/trip#trip-favorites');
 const savedCard=page.getByRole('region',{name:'Saved places',exact:true}).getByRole('article').filter({has:page.getByRole('heading',{name:'Tokyo Trip Exhibition',exact:true})});
 await savedCard.getByText('Listed dates: 17 Dec 2026, 19 Dec 2026',{exact:true}).waitFor();
 await savedCard.getByText('Find a trip day',{exact:false}).click();
 assert.equal(await savedCard.getByRole('link',{name:/Open Weekend out/}).count(),0);
 await savedCard.getByRole('link',{name:'Open Pacific holiday · 2026-12-17'}).click();
 await page.waitForURL('**/trip/pip/fixture-tokyo?date=2026-12-17');
 await page.locator('.ww-favorite-handoff').getByRole('button',{name:'Add Tokyo Trip Exhibition to this day'}).waitFor();
 assert.deepEqual(await savedPlans(),eventPlans,'the handoff opens the day without adding the event');
 await page.goto(base+'/trip/pip/fixture-melbourne?date=2026-12-17');
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Find places',exact:true}).click();
 const favorites=page.getByRole('region',{name:'Saved places for this city',exact:true});
 await favorites.getByRole('heading',{name:'Saved places near Melbourne'}).waitFor();
 assert.equal(await favorites.getByText('Tokyo Trip Exhibition',{exact:true}).count(),0,'only itinerary-city events are offered');
 await page.goto(base+'/trip/pip/fixture-tokyo?date=2026-12-18');
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Find places',exact:true}).click();
 const unlisted=favorites.getByRole('button',{name:'Tokyo Trip Exhibition is not listed for this day'});
 await unlisted.waitFor();
 assert.equal(await unlisted.isDisabled(),true,'the gap between listed dates cannot be scheduled');
 await page.getByRole('combobox',{name:'Add places to',exact:true}).selectOption('tokyo-1');
 const addOnDay=favorites.getByRole('button',{name:'Add Tokyo Trip Exhibition to this day',exact:true});
 await addOnDay.click();
 await page.getByText('Tokyo Trip Exhibition added to this day.',{exact:true}).waitFor();
 const trip=(await savedPlans())[0];
 assert.equal(trip.days[0].items[0].title,'Tokyo Trip Exhibition');
 assert.equal(trip.days[0].items[0].place,undefined,'events without coordinates do not get made-up map pins');
 assert.equal(trip.days[0].items[0].estimate,null);
 assert.equal(trip.days[1].items.length,0);
 assert.equal((await savedPlans())[1].days[0].items.length,0);
 const added=favorites.getByRole('button',{name:'Tokyo Trip Exhibition already on this day'});
 await added.waitFor();
 assert.equal(await added.isDisabled(),true,'an event cannot be added twice to the same day');
 await page.getByRole('combobox',{name:'Add places to',exact:true}).selectOption('tokyo-3');
 await addOnDay.waitFor();
 assert.equal(await addOnDay.isEnabled(),true,'another listed date is eligible');
 await page.getByLabel('Add places to',{exact:true}).selectOption('tokyo-1');
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Day',exact:true}).click();
 await page.getByLabel('Options for Tokyo Trip Exhibition',{exact:true}).click();
 await page.getByRole('button',{name:'Move to another day',exact:true}).click();
 const move=page.getByRole('form',{name:'Move stop'});
 assert.equal(await move.getByRole('option',{name:/2026-12-18/}).count(),0);
 await move.getByLabel('Move to').selectOption('tokyo-3');
 await move.getByRole('button',{name:'Confirm move'}).click();
 await page.getByText('Stop moved to Day 3.',{exact:true}).waitFor();
 const afterMove=await savedPlans();
 assert.equal(afterMove[0].days[0].items.length,0);
 assert.equal(afterMove[0].days[2].items[0].id,trip.days[0].items[0].id);
 assert.deepEqual(afterMove[0].days[2].items[0].eventListing.listedDates,['2026-12-17','2026-12-19']);
 assert.deepEqual(afterMove[1],eventPlans[1],'moving an event leaves the other trip untouched');
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Settings',exact:true}).click();
 const dateInput=page.getByLabel('Start date',{exact:true});
 await dateInput.fill('2026-12-18');
 await page.getByRole('alert').filter({hasText:'is not listed for 2026-12-20'}).waitFor();
 assert.equal(await dateInput.inputValue(),'2026-12-17');
 assert.deepEqual(await savedPlans(),afterMove,'invalid calendar shift does not change anything');
 await dateInput.fill('2026-12-15');
 await page.getByText('Start date updated.',{exact:true}).waitFor();
 await page.reload();
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Day',exact:true}).click();
 await page.getByRole('heading',{name:'Day 3 · 2026-12-17',exact:true}).waitFor();
 const itinerary=page.getByRole('region',{name:'Itinerary',exact:true});
 await itinerary.getByRole('heading',{name:'Tokyo Trip Exhibition',exact:true}).waitFor();
 const afterShift=await savedPlans();
 assert.equal(afterShift[0].startDate,'2026-12-15');
 assert.deepEqual(afterShift[0].days,afterMove[0].days,'valid date change preserves every stop and its ID');
 assert.deepEqual(afterShift[1],eventPlans[1]);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.event.destination.v1')).primary.name),'Melbourne');
 await page.goto(base+'/events');
 await calendar.getByRole('heading',{name:/^Melbourne(?:, Australia)? ·/}).waitFor();
});
test('Weather leads with the trip city and date, or says forecast unavailable outside seven days',async t=>{
 const {page,probes}=await setup(t,true,plans,true);
 await page.goto(base+runWithTrip('/weather','2026-12-17'));
 const trip=page.getByRole('region',{name:/^Tokyo · /});
 for(const exact of ['Rain or showers','8°C','2°C','80%'])await trip.getByText(exact,{exact:true}).waitFor();
 await trip.getByText('Pack a rain layer or keep an indoor option.').waitFor();
 assert.equal(await trip.getByRole('link',{name:'Back to this trip day'}).getAttribute('href'),'/trip/pip/fixture-tokyo?date=2026-12-17');
 assert.deepEqual(probes.weather,['35.68']);
 assert.equal(await page.evaluate(()=>window.unexpectedDeviceLookup||false),false);
 await page.goto(base+runWithTrip('/weather','2026-12-28'));
 await trip.getByText(/No forecast for this date/).waitFor();
 assert.equal(await trip.getByText('High',{exact:true}).count(),0);
});
for(const mobile of [false,true])test('World Clock compares three named cities without deleting older favorites on '+(mobile?'mobile':'desktop'),async t=>{
 const {page}=await setup(t,mobile);
 await page.goto(base+'/time');
 const clocks=page.getByRole('region',{name:'My city clocks'});
 await clocks.getByText('3/3 saved',{exact:true}).waitFor();
 const results=clocks.locator('.ww-clock-atlas');
 for(const name of ['Osaka','London','Paris']) await results.getByText(name,{exact:true}).waitFor();
 assert.equal(await results.locator('.ww-atlas-note').count(),4);
 assert.equal(await results.getByRole('article',{name:'Device local time'}).count(),1);
 assert.equal(await results.getByText('Melbourne',{exact:true}).count(),0);
 await clocks.getByText('Previously saved favorites').click();
 await clocks.getByRole('button',{name:'Remove New York'}).waitFor();
});

test('World Clock desktop keeps device plus three favorites on one timeline without a home clock',async t=>{
 const {page}=await setup(t,false,plans,false,{home:null,favorites:clockPreferences.favorites});
 await page.goto(base+'/time');
 const board=page.getByRole('region',{name:'My city clocks'}).locator('.ww-clock-atlas');
 await board.getByText('New York',{exact:true}).waitFor();
 const cards=board.locator('.ww-saved-city');
 assert.equal(await cards.count(),4);
 assert.equal(await board.locator('.ww-atlas-rail i').count(),4);
});

for (const mobile of [false,true]) test('Melbourne to Japan: itinerary date, forecast and original spending currency stay aligned on '+(mobile?'mobile':'desktop'),async t=>{
 const {page,probes}=await setup(t,mobile,plans,true);
 const snapshot=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1')));
 await page.goto(base+'/trip/pip/fixture-tokyo?date=2026-12-18');
 await page.getByRole('combobox',{name:'Itinerary day',exact:true}).selectOption('tokyo-1');
 await page.getByRole('heading',{name:'Day 1 · 2026-12-17',exact:true}).waitFor();
 const warning=page.getByRole('dialog',{name:'Weather may affect this day',exact:true});
 const weatherButton=page.getByRole('button',{name:'Weather for this day',exact:true});
 await weatherButton.locator('.ww-trip-weather-dot').waitFor();
 assert.equal(await warning.count(),0,'ordinary rain does not interrupt planning');
 await weatherButton.click();
 await warning.getByText('Rain or showers forecast',{exact:true}).waitFor();
 assert.match(await warning.textContent(),/Tokyo, Japan · 2026-12-17/);
 assert.equal(await warning.getByText('80%',{exact:true}).count(),1);
 const beforeClose=await snapshot();
 const priorWeatherCalls=probes.weatherPlaces.length;
 assert.ok(priorWeatherCalls>0,'the itinerary checked its own destination for a weather warning');
 const inTokyo=({lat,lng})=>Math.abs(lat-35.68)<.02&&Math.abs(lng-139.77)<.13;
 const routeBefore=page.url();
 await warning.getByRole('button',{name:'Keep current plan',exact:true}).click();
 await warning.waitFor({state:'hidden'});
 assert.equal(page.url(),routeBefore);
 assert.deepEqual(await snapshot(),beforeClose);
 await weatherButton.click();
 await warning.getByText('80%',{exact:true}).waitFor();
 assert.equal(probes.weatherPlaces.length,priorWeatherCalls,'dialog reuses the saved itinerary forecast');
 await page.keyboard.press('Escape');
 await warning.waitFor({state:'hidden'});
 assert.equal(await weatherButton.evaluate(el=>el===document.activeElement),true);
 await page.getByRole('combobox',{name:'Itinerary day',exact:true}).selectOption('tokyo-2');
 await weatherButton.click();
 const forecast=page.getByRole('dialog',{name:'Weather for this day',exact:true});
 await forecast.getByText(/No forecast/).waitFor();
 assert.equal(await forecast.getByText('80%',{exact:true}).count(),0,'another day must not inherit the previous forecast');
 assert.ok(probes.weatherPlaces.every(inTokyo),'the modal never requests Melbourne weather');
 assert.equal(await page.evaluate(()=>window.unexpectedDeviceLookup||false),false);
 await forecast.getByRole('button',{name:'Close weather forecast'}).click();
 await page.getByRole('heading',{name:'Day 2 · 2026-12-18',exact:true}).waitFor();
 await page.clock.setFixedTime(new Date('2026-12-20T08:00:00Z'));
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Settings',exact:true}).click();
 await page.getByRole('link',{name:'View trip budget',exact:true}).click();
 await page.getByRole('navigation',{name:'Daily Spending views'}).getByRole('link',{name:'Record Spending'}).click();
 const logDate=page.getByLabel('Log date',{exact:true});
 await logDate.waitFor();
 assert.equal(await logDate.inputValue(),'2026-12-18');
 const expense=page.getByRole('form',{name:'Log an expense',exact:true});
 await page.getByRole('link',{name:'Log an expense',exact:true}).click();
 const currencyPrompt=page.getByRole('dialog',{name:'Travel-day currency reminder',exact:true});
 await currencyPrompt.getByRole('button',{name:/^JPY ·/}).click();
 assert.equal(await expense.getByLabel('Expense currency',{exact:true}).inputValue(),'JPY');
 await revealReceiptDetails(expense);await expense.getByLabel('Expense itinerary',{exact:true}).selectOption('fixture-tokyo');
 await revealReceiptDetails(expense);await expense.getByLabel('Purchase name',{exact:true}).fill('Station lunch');
 await expense.getByLabel('Expense amount',{exact:true}).fill('650');
 await expense.getByRole('button',{name:'Add expense',exact:true}).click();
 await page.getByLabel('Budget currency',{exact:true}).selectOption('AUD');
 await page.reload();
 const data=await page.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')));
 assert.deepEqual(data.expenses.map(e=>[e.name,e.day,e.currency,e.amount,e.itineraryId]),[['Station lunch','2026-12-18','JPY',650,'fixture-tokyo']]);
 assert.deepEqual(await snapshot(),plans,'reading weather and logging an expense must not alter either itinerary');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

async function openTokyoStop(page){
 await page.getByRole('region',{name:'Nearby places'}).getByRole('button',{name:'Add Tokyo Trip Garden to a trip',exact:true}).click();
 return page.getByRole('dialog',{name:'Add to a trip'});
}

for(const mobile of [true,false])test('first Explore stop carries its city and exact pin into a reviewed trip on '+(mobile?'mobile':'desktop'),async t=>{
 const {page}=await setup(t,mobile,[]);
 await page.goto(base+'/attractions');
 // The named city was searched manually, not inferred from the visitor’s device.
 await page.getByLabel('City or coordinates').fill('Tokyo');
 await page.getByRole('button',{name:'Search',exact:true}).click();
 const first=await openTokyoStop(page);
 await first.getByRole('link',{name:'Create a trip with this place'}).click();
 const form=page.getByRole('form',{name:'Create a starter itinerary'});
 await form.getByLabel('Destination',{exact:true}).waitFor();
 assert.equal(await form.getByLabel('Destination',{exact:true}).inputValue(),'Tokyo, Japan');
 assert.equal(await form.getByLabel('Day for Tokyo Trip Garden').inputValue(),'1');
 assert.equal(await form.getByLabel('Days',{exact:true}).inputValue(),'1');
 await form.getByRole('link',{name:'Cancel',exact:true}).click();
 await page.waitForURL('**/attractions');
 // URL settles before Explore's city restoration effect. Wait for the rendered evidence, not a transient placeholder.
 const restoredArea=page.locator('.ww-discovery-area-name').filter({hasText:/Tokyo, Japan/});
 await restoredArea.waitFor();
 assert.match(await restoredArea.innerText(),/Tokyo, Japan/);
 const snapshot=()=>page.evaluate(()=>({itineraries:JSON.parse(localStorage.getItem('wander.pip.itineraries.v1')||'[]'),saved:JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')||'{}').saved||[]}));
 assert.deepEqual(await snapshot(),{itineraries:[],saved:[]});
 await page.goto(base+'/trip');
 await page.getByRole('link',{name:'Make a trip',exact:true}).click();
 assert.equal(await form.getByLabel('Destination',{exact:true}).inputValue(),'');
 assert.equal(await form.getByLabel('Day for Tokyo Trip Garden').count(),0);
 await page.goto(base+runWithTrip('/attractions','2026-12-18'));
 await (await openTokyoStop(page)).getByRole('link',{name:'Create a trip with this place'}).click();
 await form.getByLabel('Start date',{exact:true}).fill('2026-12-18');
 await form.getByLabel('Days',{exact:true}).fill('2');
 await form.getByLabel('Day for Tokyo Trip Garden').selectOption('2');
 if(!await form.getByLabel('Departure city',{exact:true}).inputValue())await form.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 await page.getByText(/Day 2 · 2026-12-19: Tokyo Trip Garden/).waitFor();
 assert.deepEqual(await snapshot(),{itineraries:[],saved:[]});
 await page.getByRole('button',{name:'Save to My Trip',exact:true}).click();
 await page.waitForURL(url=>url.pathname.startsWith('/trip/pip/')&&url.searchParams.get('date')==='2026-12-19'&&url.searchParams.get('page')==='map');
 await page.getByRole('heading',{name:'Day 2 · 2026-12-19',exact:true}).waitFor();
 const map=page.getByRole('region',{name:"Map of this day's confirmed stops"});
 await map.getByText('1 pinned',{exact:true}).waitFor();
 await map.locator('.leaflet-container').waitFor();
 assert.equal(await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).getAttribute('aria-current'),'page');
 const after=await snapshot();
 assert.equal(after.itineraries.length,1);
 assert.equal(after.itineraries[0].days[0].items.length,0);
 const stop=after.itineraries[0].days[1].items[0];
 assert.equal(stop.category,'Sightseeing');
 assert.deepEqual(stop.place,{id:'attraction:tested-park',name:'Tokyo Trip Garden',latitude:35.69,longitude:139.745});
 assert.deepEqual(after.saved,[],'adding a stop never silently favorites it');
 await page.reload();
 await page.getByRole('heading',{name:'Day 2 · 2026-12-19',exact:true}).waitFor();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

test('a duplicate in the only eligible Tokyo day links to the existing stop rather than a new trip',async t=>{
 const {page}=await setup(t);
 await page.addInitScript(()=>{
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{
   id:'duplicate',destination:'Tokyo, Japan',currency:'JPY',source:'manual',budget:0,name:'Tokyo day',startDate:'2026-12-18',
   days:[{id:'first',items:[{id:'stop1',title:'Tokyo Trip Garden',time:'',category:'Sightseeing',estimate:null,
    place:{id:'attraction:tested-park',name:'Tokyo Trip Garden',latitude:35.69,longitude:139.745}}]}]}]));
 });
 await page.goto(base+runWithTrip('/attractions','2026-12-18'));
 const dialog=await openTokyoStop(page);
 await dialog.getByText(/Already planned in Tokyo day/).waitFor();
 assert.equal(await dialog.getByRole('link',{name:'Create a trip with this place'}).count(),0);
 assert.equal(await dialog.getByRole('link',{name:'Open this day'}).getAttribute('href'),'/trip/pip/duplicate?date=2026-12-18');
});

test('an unnamed coordinate does not prefill a destination with an invented city',async t=>{
 const {page}=await setup(t,false,[]);
 await page.goto(base+'/attractions');
 await page.getByLabel('City or coordinates').fill('35.68, 139.77');
 await page.getByRole('button',{name:'Search',exact:true}).click();
 const dialog=await openTokyoStop(page);
 await dialog.getByText(/Search for a named city/).waitFor();
 assert.equal(await dialog.getByRole('link',{name:'Create a trip with this place'}).count(),0);
});

for(const mobile of [true,false])test('direct Explore add from result and map focus keeps the selected trip day on '+(mobile?'mobile':'desktop'),async t=>{
 const {page}=await setup(t,mobile);
 const stored=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1')));
 const dayUrl=base+'/trip/pip/fixture-tokyo?date=2026-12-18';
 await page.goto(dayUrl);
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Find places',exact:true}).click();
 const panel=page.getByRole('region',{name:'Find places',exact:true});
 assert.equal(await panel.getByRole('combobox',{name:'Add places to'}).inputValue(),'tokyo-2');
 if(process.env.DISCOVERY_SCREENSHOTS)await page.screenshot({path:process.env.DISCOVERY_SCREENSHOTS+'/find-places-'+(mobile?'390':'1280')+'.png'});
 await panel.getByRole('link',{name:'Explore Tokyo',exact:true}).click();
 await page.waitForURL(/\/attractions\?.*trip=fixture-tokyo/);
 const back=page.getByRole('link',{name:'Back to this trip day',exact:true});
 assert.equal(await back.getAttribute('href'),'/trip/pip/fixture-tokyo?date=2026-12-18');
 const card=page.getByRole('region',{name:'Nearby places'}).getByRole('article').filter({has:page.getByRole('heading',{name:'Tokyo Trip Garden',exact:true})});
 const add=card.getByRole('button',{name:'Add Tokyo Trip Garden to a trip',exact:true});
 await add.waitFor();
 await card.scrollIntoViewIfNeeded();
 if(process.env.DISCOVERY_SCREENSHOTS)await page.screenshot({path:process.env.DISCOVERY_SCREENSHOTS+'/explore-results-'+(mobile?'390':'1280')+'.png'});
 const boxes=await card.locator('.ww-card-action-row > :is(a,button)').evaluateAll(nodes=>nodes.map(node=>({w:node.clientWidth,h:node.getBoundingClientRect().height,content:node.scrollWidth})));
 assert.equal(boxes.length,4);assert.ok(boxes.every(b=>b.h>=44&&b.content<=b.w+1),'all immediate actions must fit at the selected device width');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await card.getByRole('button',{name:'Save Tokyo Trip Garden',exact:true}).click();
 await card.getByRole('button',{name:'Unsave Tokyo Trip Garden',exact:true}).waitFor();
 assert.deepEqual(await stored(),plans,'favorites do not schedule a stop');
 await add.click();
 const dialog=page.getByRole('dialog',{name:'Add to a trip'});await dialog.waitFor();
 assert.equal(await dialog.getByLabel('Trip and day').locator('option:checked').textContent(),'Pacific holiday · 2026-12-18');
 await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
 assert.deepEqual(await stored(),plans,'cancel does not schedule a stop');
 const focus=page.getByRole('region',{name:'Place in focus'}).getByRole('button',{name:'Add Tokyo Trip Garden to a trip in focus',exact:true});
 await focus.click();await dialog.waitFor();
 assert.equal(await dialog.getByLabel('Trip and day').locator('option:checked').textContent(),'Pacific holiday · 2026-12-18');
 await dialog.getByRole('button',{name:'Add to day',exact:true}).click();
 await dialog.getByRole('status').getByText('Added to Pacific holiday · 2026-12-18.').waitFor();
 if(process.env.DISCOVERY_SCREENSHOTS)await page.screenshot({path:process.env.DISCOVERY_SCREENSHOTS+'/added-confirmation-'+(mobile?'390':'1280')+'.png'});
 const after=await stored();
 assert.deepEqual(after[1],plans[1]);assert.equal(after[0].days[0].items.length,0);
 assert.equal(after[0].days[1].items[0].title,'Tokyo Trip Garden');
 assert.deepEqual(after[0].days[1].items[0].place,{id:'attraction:tested-park',name:'Tokyo Trip Garden',latitude:35.69,longitude:139.745});
 await dialog.getByRole('button',{name:'Keep exploring',exact:true}).click();
 await add.click();await dialog.getByText(/Already planned in Pacific holiday · 2026-12-18/).waitFor();
 assert.equal(await dialog.getByLabel('Trip and day').inputValue(),'');
 assert.equal(await dialog.getByRole('button',{name:'Add to day',exact:true}).isDisabled(),true);
 await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
 await back.click();await page.waitForURL(dayUrl);
 await page.getByRole('region',{name:'Itinerary',exact:true}).getByRole('heading',{name:'Tokyo Trip Garden',exact:true}).waitFor();
 await page.reload();await page.getByRole('region',{name:'Itinerary',exact:true}).getByRole('heading',{name:'Tokyo Trip Garden',exact:true}).waitFor();
 assert.deepEqual(await stored(),after,'selected day and exact place survive refresh');
});
