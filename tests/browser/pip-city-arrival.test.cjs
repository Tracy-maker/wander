const {revealReceiptDetails}=require('./receipt-details.cjs');
const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname));
const storage='wander.pip.itineraries.v1';
const minute=value=>{const [h,m]=value.split(':').map(Number);return h*60+m};
async function arrivalRange(day,expected){
 const [earliest,label]=expected.split(' · ');
 const row=day.getByText(new RegExp('^\\d{2}:\\d{2}–\\d{2}:\\d{2} · '+label+'$'));
 await row.waitFor();const [from,until]=(await row.textContent()).split(' · ')[0].split('–');
 assert.ok(minute(from)>=minute(earliest)&&minute(from)<=minute(earliest)+60,'respect arrival block and only shift for feasibility');
 assert.ok(minute(until)>minute(from)&&minute(until)<1440,'display the full estimated visit within the local day');
 return [minute(from),minute(until)];
}

const osaka={id:'osaka',name:'Osaka trip',destination:'Osaka, Japan',currency:'JPY',budget:5000,startDate:'2031-02-14',days:[{items:[]},{items:[]}]};
for(const width of [390,1280])test('Dalian city choices and overlapping Osaka arrival at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width,height:840}});let modelCalls=0;
 await p.addInitScript(({storage,osaka})=>{if(!localStorage.getItem(storage))localStorage.setItem(storage,JSON.stringify([osaka]));},{storage,osaka});
 await p.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname==='/api/events')return r.fulfill({json:{events:[],holidays:[]}});
  if(u.pathname==='/api/travel-agent'){modelCalls++;return r.fulfill({status:429,json:{error:'busy'}});}
  if(u.pathname==='/api/discover'){
   const food=u.searchParams.get('type')==='restaurants',place=(id,name,kind,cuisine)=>({id,name,latitude:38.914,longitude:121.615,kind,cuisine,hours:'24/7',source:'Synthetic test listing'});
   return r.fulfill({json:{places:food?[place('burger','Burger House','restaurant','burger'),place('seafood','Harbour Seafood','restaurant','seafood')]:[place('museum','City Museum','museum'),place('park','Waterfront Park','park'),place('pier','Harbour Viewpoint','viewpoint')]}});
  }
  return r.continue();
 });
 await p.goto(base+'/trip');
 await p.getByRole('button',{name:'Ask Pip',exact:true}).click();
 const pip=p.getByRole('complementary',{name:'Pip travel assistant'});
 await pip.getByRole('textbox',{name:'Ask Pip'}).fill(width===390?'dalian':'大连');
 await pip.getByRole('button',{name:'Send',exact:true}).click();
 const card=pip.getByRole('group',{name:'Explore Dalian, China'});
 await pip.getByText(/Dalian is a coastal city/).waitFor();
 assert.match(await card.getByRole('link',{name:'Find food'}).getAttribute('href'),/view=food.*Dalian/);
 assert.match(await card.getByRole('link',{name:'See sights'}).getAttribute('href'),/destination=Dalian/);
 await card.getByRole('button',{name:'Plan with Pip'}).click();
 const wizard=pip.getByRole('region',{name:'Plan a trip with Pip'});
 await wizard.getByLabel('Departure city',{exact:true}).fill('Osaka, Japan');
 await wizard.getByRole('button',{name:'Next',exact:true}).click();
 await wizard.getByRole('combobox',{name:'What would you like to eat?'}).selectOption('seafood');
 await wizard.getByRole('combobox',{name:'What would you like to see?'}).selectOption('outdoors');
 await wizard.getByRole('combobox',{name:'How many travelers?'}).selectOption('3');
 await wizard.getByLabel('Start date').fill('2031-02-17');
 await wizard.getByRole('button',{name:'Next',exact:true}).click();
 await wizard.getByRole('heading',{name:'How long is your trip?'}).waitFor();
 await wizard.getByRole('button',{name:'Back',exact:true}).click();
 await wizard.getByLabel('Start date').fill('2031-02-15');
 await wizard.getByRole('button',{name:'Next',exact:true}).click();
 await wizard.getByText(/already part of a saved trip in Osaka/).waitFor();
 await wizard.getByRole('button',{name:'Yes, it’s a travel day'}).click();
 await wizard.getByLabel('Arrival time').fill('19:00');
 await wizard.getByRole('button',{name:'Next',exact:true}).click();
 await wizard.getByRole('button',{name:width===390?'Leave arrival day open':'Plan after I arrive',exact:true}).click();
 await wizard.getByRole('button',{name:'2 days',exact:true}).click();
 await wizard.getByRole('button',{name:'Decide later',exact:true}).click();
 await p.waitForURL('**/trip/draft/*');
 assert.equal(await pip.isVisible(),false);
 const dialog=p.getByRole('dialog',{name:'Plan the open time'});
 await dialog.getByRole('heading',{name:'Review your draft',exact:true}).waitFor();
 const day1=dialog.getByRole('region',{name:'Draft for Day 1'});
 const day2=dialog.getByRole('region',{name:'Draft for Day 2'});
 await day2.getByText(/Harbour Seafood|Burger House/).first().waitFor();
 await day2.getByText(/Waterfront Park|Harbour Viewpoint/).first().waitFor();
 if(width===390)await day1.getByText('Arrival day kept open.').waitFor();
 else{
  const meal=await arrivalRange(day1,'20:00 · Dinner'),sight=await arrivalRange(day1,'21:15 · Evening');
  assert.ok(meal[1]<=sight[0],'full dinner and evening visit must not overlap');
  assert.doesNotMatch(await day1.innerText(),/Breakfast|Lunch|Afternoon/);
 }
 await dialog.getByRole('button',{name:/Add \d+ selected to draft/}).click();
 const read=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),storage);
 assert.deepEqual(await read(),[osaka]);
 await p.waitForURL('**/trip/draft/*');
 await p.getByRole('button',{name:'Save to My Trip',exact:true}).click();
 await p.getByText('Trip saved',{exact:true}).waitFor();
 await p.reload();
 const [dalian,old]=await read();
 assert.deepEqual(old,osaka);assert.equal(dalian.travelerCount,3);
 assert.equal(dalian.destination,'Dalian, China');assert.equal(dalian.currency,'CNY');assert.equal(dalian.destinationCity.country,'CN');assert.equal(dalian.destinationCity.zone,'Asia/Shanghai');assert.ok(Number.isFinite(dalian.destinationCity.lat));
 assert.equal(dalian.arrival.time,'19:00');assert.equal(dalian.arrival.planThatDay,width!==390);
 assert.equal(dalian.days[0].items.length,width===390?0:2);
 await p.clock.setFixedTime(new Date('2031-02-15T12:00:00Z'));
 await p.goto(base+'/trip?spendingDate=2031-02-15#trip-log');
 const prompt=p.getByRole('dialog',{name:'Travel-day currency reminder'});
 await prompt.getByRole('button',{name:'CNY · Dalian, China',exact:true}).waitFor();
 await prompt.getByRole('button',{name:'JPY · Osaka, Japan',exact:true}).click();
 const expense=p.getByRole('form',{name:'Log an expense'});
 await revealReceiptDetails(expense);await expense.getByLabel('Expense itinerary').selectOption('osaka');
 await revealReceiptDetails(expense);await expense.getByLabel('Purchase name').fill('Osaka station lunch');
 await expense.getByLabel('Expense amount').fill('900');
 await expense.getByRole('button',{name:'Add expense'}).click();
 await expense.getByLabel('Expense currency').selectOption('CNY');
 await revealReceiptDetails(expense);await expense.getByLabel('Expense itinerary').selectOption(dalian.id);
 await revealReceiptDetails(expense);await expense.getByLabel('Purchase name').fill('Dalian dinner');
 await expense.getByLabel('Expense amount').fill('52.40');
 await expense.getByRole('button',{name:'Add expense'}).click();
 const paid=await p.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')).expenses);
 assert.deepEqual(paid.map(e=>[e.currency,e.amount,e.itineraryId]),[['JPY',900,'osaka'],['CNY',5240,dalian.id]]);
 assert.equal(modelCalls,0);
});

for(const [width,arrival,meal,sight] of [[390,'07:30','09:00 · Breakfast','10:30 · Morning'],[1280,'13:30','14:30 · Lunch','15:45 · Afternoon']]){
 test('manual cross-city setup shares the arrival rule at '+arrival,async t=>{
  const browser=await chromium.launch();t.after(()=>browser.close());
  const p=await browser.newPage({viewport:{width,height:840}});p.setDefaultTimeout(10000);
  await p.addInitScript(({storage,osaka})=>{if(!localStorage.getItem(storage))localStorage.setItem(storage,JSON.stringify([osaka]));},{storage,osaka});
  await p.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname==='/api/events')return r.fulfill({json:{events:[],holidays:[]}});
   if(u.pathname!=='/api/discover')return r.continue();
   const food=u.searchParams.get('type')==='restaurants',kind=food?'cafe':'museum';
   return r.fulfill({json:{places:Array.from({length:12},(_,i)=>({id:kind+i,name:kind+' '+i,latitude:38.914+i/12000,longitude:121.615,kind,hours:'24/7',source:'Synthetic test listing'}))}});
  });
  await p.goto(base+'/trip#trip-starter');
  const form=p.getByRole('form',{name:'Create a starter itinerary'});
  await form.getByLabel('Destination',{exact:true}).fill('Dalian');
  await form.getByLabel('Start date',{exact:true}).fill('2031-02-17');
  assert.equal(await form.getByLabel('Travel day',{exact:true}).count(),0);
  await form.getByLabel('Start date',{exact:true}).fill('2031-02-15');
  await form.getByText(/Currencies for this date: JPY, CNY/).waitFor();
  if(!await form.getByLabel('Departure city',{exact:true}).inputValue())await form.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
  await form.getByRole('button',{name:'Review trip',exact:true}).click();
  await p.getByText('Confirm your travel day before reviewing this trip.').waitFor();
  await form.getByLabel('Travel day',{exact:true}).selectOption('transfer');
  await form.getByLabel('Arrival time (local, if known)',{exact:true}).fill(arrival);
  await form.getByLabel('Arrival day',{exact:true}).selectOption('plan');
  await form.getByText('Add places or draft with Pip',{exact:true}).click();
  await form.getByRole('button',{name:'Draft with Pip',exact:true}).click();
  const dialog=p.getByRole('dialog',{name:'Plan the open time'});
  await dialog.getByRole('heading',{name:'Review your draft'}).waitFor();
  const day=dialog.getByRole('region',{name:'Draft for Day 1'});
  const mealRange=await arrivalRange(day,meal),sightRange=await arrivalRange(day,sight);
  assert.ok(mealRange[1]<=sightRange[0],'arrival meal and full visit must not overlap');
  assert.equal(await day.getByRole('checkbox').count(),2);
  await dialog.getByRole('button',{name:/Add \d+ selected to draft/}).click();
  await p.getByRole('button',{name:'Save to My Trip'}).click();
  await p.getByText('Trip saved',{exact:true}).waitFor();
  const [newTrip,unchanged]=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),storage);
  assert.equal(newTrip.currency,'CNY');assert.equal(newTrip.arrival.time,arrival);
  assert.equal(newTrip.days[0].items.length,2);assert.deepEqual(unchanged,osaka);
 });
}

test('a free-form Pip draft cannot silently save over an overlapping city date',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:390,height:840}});
 await p.addInitScript(({storage,osaka})=>localStorage.setItem(storage,JSON.stringify([osaka])),{storage,osaka});
 await p.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname==='/api/events')return r.fulfill({json:{events:[],holidays:[]}});
  if(u.pathname==='/api/travel-agent')return r.fulfill({json:{answer:'Here’s a draft to review.',itinerary:{
   name:'Dalian plan',destination:'Dalian, China',startDate:'2031-02-15',currency:'CNY',budget:600,days:[{day:1,items:[{title:'Draft morning stop',time:'09:00',category:'Sightseeing',estimate:null}]}]
  }}});
  return r.continue();
 });
 await p.goto(base+'/trip');
 await p.getByRole('button',{name:'Ask Pip',exact:true}).click();
 const pip=p.getByRole('complementary',{name:'Pip travel assistant'});
 await pip.getByRole('textbox',{name:'Ask Pip'}).fill('Could you suggest a Dalian itinerary with local food?');
 await pip.getByRole('button',{name:'Send',exact:true}).click();
 await p.waitForURL('**/trip/draft/*');
 await p.getByRole('button',{name:'Review travel day',exact:true}).click();
 const guide=p.getByRole('region',{name:'Plan a trip with Pip'});
 await guide.getByLabel('Departure city',{exact:true}).fill('Osaka, Japan');
 await guide.getByRole('button',{name:'Next',exact:true}).click();
 assert.equal(await guide.getByLabel('Start date').inputValue(),'2031-02-15');
 await guide.getByRole('button',{name:'Next',exact:true}).click();
 await guide.getByText(/already part of a saved trip in Osaka/).waitFor();
 assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),storage),[osaka]);
});

for(const [arrival,shortcut] of [['2031-02-16',true],['2031-02-18',false]]){
 test('a conflicting Osaka to Dalian trip begins on actual arrival '+arrival,async t=>{
  const browser=await chromium.launch();t.after(()=>browser.close());
  const p=await browser.newPage({viewport:{width:390,height:840}});p.setDefaultTimeout(7500);
  await p.addInitScript(({storage,osaka})=>{if(!localStorage.getItem(storage))localStorage.setItem(storage,JSON.stringify([osaka]));},{storage,osaka});
  await p.route('**/*',r=>{const u=new URL(r.request().url());return u.origin!==new URL(base).origin?r.abort():u.pathname==='/api/events'?r.fulfill({json:{events:[],holidays:[]}}):u.pathname==='/api/discover'?r.fulfill({json:{places:[]}}):r.continue();});
  await p.goto(base+'/trip');
  await p.getByRole('button',{name:'Ask Pip',exact:true}).click();
  const pip=p.getByRole('complementary',{name:'Pip travel assistant'});
  await pip.getByRole('textbox',{name:'Ask Pip'}).fill('Dalian');
  await pip.getByRole('button',{name:'Send',exact:true}).click();
  await pip.getByRole('group',{name:'Explore Dalian, China'}).getByRole('button',{name:'Plan with Pip'}).click();
  const wizard=pip.getByRole('region',{name:'Plan a trip with Pip'});
 await wizard.getByLabel('Departure city',{exact:true}).fill('Osaka, Japan');
 await wizard.getByRole('button',{name:'Next',exact:true}).click();
  await wizard.getByLabel('Start date').fill('2031-02-14');
  await wizard.getByRole('button',{name:'Next',exact:true}).click();
  assert.equal(await wizard.getByLabel('Departure date').inputValue(),'2031-02-15');
  if(shortcut)await wizard.getByRole('button',{name:'Arrive the next day'}).click();
  else await wizard.getByLabel('Arrival date',{exact:true}).fill(arrival);
  await wizard.getByRole('button',{name:'Use arrival date'}).click();
  await wizard.getByText('Arriving '+arrival+'. Use local time in Dalian.').waitFor();
  await wizard.getByRole('button',{name:'Not sure · leave that day open'}).click();
  await wizard.getByRole('button',{name:'5 days',exact:true}).click();
  await wizard.getByRole('button',{name:'Decide later',exact:true}).click();
  await p.waitForURL('**/trip/draft/*');
  await p.getByRole('button',{name:'Close Pip draft',exact:true}).click();
  await p.getByRole('button',{name:'Save dates for manual planning',exact:true}).click();
  await p.getByText('Trip saved',{exact:true}).waitFor();
  const [saved,previous]=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),storage);
  assert.equal(saved.startDate,arrival);assert.equal(saved.days.length,5);
  assert.equal(saved.arrival.departureDate,'2031-02-15');
  assert.deepEqual(saved.days[0].items,[]);assert.deepEqual(previous,osaka);
 });
}

test('existing Osaka and Dalian plans show both overlapping dates without rewriting either',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:1280,height:840}});p.setDefaultTimeout(7500);
 const dalian={...osaka,id:'dalian',name:'Dalian trip',destination:'Dalian, China',currency:'CNY',days:Array.from({length:5},()=>({items:[]}))};
 const original=[dalian,osaka];
 await p.addInitScript(({storage,original})=>localStorage.setItem(storage,JSON.stringify(original)),{storage,original});
 await p.route('**/*',r=>{const u=new URL(r.request().url());return u.origin!==new URL(base).origin?r.abort():u.pathname==='/api/events'?r.fulfill({json:{events:[],holidays:[]}}):u.pathname==='/api/discover'?r.fulfill({json:{places:[]}}):r.continue();});
 await p.goto(base+'/trip/pip/dalian');
 const notice=p.getByRole('complementary',{name:'Overlapping trip dates'});
 await notice.getByText(/2031-02-14 to 2031-02-15/).waitFor();
 await p.getByRole('link',{name:'Overview',exact:true}).click();
 await p.getByRole('button',{name:'Start trip',exact:true}).click();
 await p.getByRole('alert').filter({hasText:'Change the dates in Plan settings before starting'}).waitFor();
 await p.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'My Itinerary',exact:true}).click();
 await notice.getByRole('link',{name:'Osaka, Japan'}).click();
 await notice.getByRole('link',{name:'Dalian, China'}).waitFor();
 assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),storage),original);
});

test('manual review blocks overlap in the middle of a new trip even when its first day is free',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1280,height:850}});page.setDefaultTimeout(7500);
 const later={...osaka,startDate:'2031-02-16'};
 await page.addInitScript(({storage,later})=>localStorage.setItem(storage,JSON.stringify([later])),{storage,later});
 await page.route('**/*',r=>{const u=new URL(r.request().url());return u.origin!==new URL(base).origin?r.abort():u.pathname==='/api/events'?r.fulfill({json:{events:[],holidays:[]}}):u.pathname==='/api/discover'?r.fulfill({json:{places:[]}}):r.continue();});
 await page.goto(base+'/trip#trip-starter');
 const form=page.getByRole('form',{name:'Create a starter itinerary'});
 await form.getByLabel('Destination',{exact:true}).fill('Dalian');
 await form.getByLabel('Start date',{exact:true}).fill('2031-02-14');
 await form.getByLabel('Days',{exact:true}).fill('4');
 if(!await form.getByLabel('Departure city',{exact:true}).inputValue())await form.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 await form.getByRole('alert').filter({hasText:'These dates overlap another city.'}).waitFor();
 assert.deepEqual(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),storage),[later]);
});

for(const mode of ['manual','guided'])test('first trip can optionally leave arrival day open without any existing trip in '+mode,async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
 const page=await b.newPage({viewport:{width:390,height:840}});page.setDefaultTimeout(9000);
 await page.route('**/*',r=>{const u=new URL(r.request().url());return u.origin!==new URL(base).origin?r.abort():u.pathname==='/api/events'?r.fulfill({json:{events:[],holidays:[]}}):u.pathname==='/api/discover'?r.fulfill({json:{places:[]}}):r.continue();});
 await page.goto(base+(mode==='manual'?'/trip#trip-starter':'/trip'));
 let panel;
 if(mode==='guided'){
  await page.getByRole('button',{name:'Ask Pip to plan',exact:true}).click();
  panel=page.getByRole('region',{name:'Plan a trip with Pip'});
  await panel.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
  await panel.getByRole('button',{name:'Next',exact:true}).click();
  await panel.getByLabel('Destination',{exact:true}).fill('Dalian');
  await panel.getByRole('button',{name:'Next',exact:true}).click();
 }else{
  panel=page.getByRole('form',{name:'Create a starter itinerary'});
  await panel.getByLabel('Destination',{exact:true}).fill('Dalian');
 }
 await panel.getByLabel('Start date',{exact:true}).fill('2031-03-16');
 const firstDay=panel.getByLabel('First day',{exact:true});
 assert.equal(await firstDay.isVisible(),false);
 if(mode==='manual')await panel.getByText('Optional trip details',{exact:true}).click();
 await panel.getByText('Arrival day (optional)',{exact:true}).click();
 await firstDay.selectOption('open');
 if(mode==='guided'){
  await panel.getByRole('button',{name:'Next',exact:true}).click();
  await panel.getByRole('button',{name:'2 days',exact:true}).click();
  await panel.getByRole('button',{name:'Decide later',exact:true}).click();
  await page.waitForURL('**/trip/draft/*');
  await page.getByRole('button',{name:'Close Pip draft',exact:true}).click();
 }else{
  if(!await panel.getByLabel('Departure city',{exact:true}).inputValue())await panel.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
  await panel.getByRole('button',{name:'Review trip',exact:true}).click();
 }
 await page.getByText(mode==='guided'?'Your arrival day is left open. Pip can suggest stops for the other days.':'Day 1 is left open for travel.',{exact:true}).waitFor();
 await page.getByRole('button',{name:mode==='guided'?'Save dates for manual planning':'Save to My Trip',exact:true}).click();
 await page.getByText('Trip saved',{exact:true}).waitFor();
 const [trip]=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),storage);
 assert.deepEqual(trip.arrival,{date:'2031-03-16',planThatDay:false});
 assert.deepEqual(trip.days[0].items,[]);
});

test('non-catalog chat result keeps the specific geonames city through Plan with Pip, review and save',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:390,height:840}});p.setDefaultTimeout(12000);
 const selected={id:2966778,name:'Ballina',admin1:'Connacht',country:'Ireland',country_code:'IE',latitude:54.114,longitude:-9.151,timezone:'Europe/Dublin'};
 let geocode=0;
 await p.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='geocoding-api.open-meteo.com'&&u.searchParams.get('name')==='Ballina'){
   geocode++;return r.fulfill({json:{results:[selected]},headers:{'Access-Control-Allow-Origin':'*'}});
  }
  if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname==='/api/events')return r.fulfill({json:{events:[],holidays:[]}});
  if(u.pathname==='/api/discover'){
   const food=u.searchParams.get('type')==='restaurants',kind=food?'cafe':'museum';
   return r.fulfill({json:{places:Array.from({length:8},(_,i)=>({id:kind+i,name:kind+' '+i,latitude:selected.latitude+i/10000,longitude:selected.longitude,kind,hours:'24/7',source:'Synthetic test listing'}))}});
  }
  return r.continue();
 });
 await p.goto(base+'/trip');await p.getByRole('button',{name:'Ask Pip',exact:true}).click();
 const pip=p.getByRole('complementary',{name:'Pip travel assistant'});
 await pip.getByRole('textbox',{name:'Ask Pip'}).fill("I'm in Ballina, Ireland");await pip.getByRole('button',{name:'Send',exact:true}).click();
 await pip.getByRole('button',{name:'Plan with Pip',exact:true}).click();
 const wizard=pip.getByRole('region',{name:'Plan a trip with Pip'});
 await wizard.getByLabel('Departure city',{exact:true}).fill('Melbourne, Australia');await wizard.getByRole('button',{name:'Next',exact:true}).click();
 await wizard.getByLabel('Start date').fill('2031-05-10');await wizard.getByRole('button',{name:'Next',exact:true}).click();
 await wizard.getByRole('button',{name:'2 days',exact:true}).click();await wizard.getByRole('button',{name:'Decide later',exact:true}).click();
 const dialog=p.getByRole('dialog',{name:'Plan the open time'});
 await dialog.getByRole('heading',{name:'Review your draft',exact:true}).waitFor();
 await dialog.getByRole('button',{name:/Add \d+ selected to draft/}).click();
 await p.getByRole('button',{name:'Save to My Trip',exact:true}).click();
 await p.getByText('Trip saved',{exact:true}).waitFor();await p.reload();
 const [saved]=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),storage);
 assert.deepEqual(saved.destinationCity,{name:'Ballina, Connacht, Ireland',zone:'Europe/Dublin',lat:54.114,lng:-9.151,country:'IE',providerId:'geonames:2966778',region:'Connacht'});
 assert.equal(saved.budgetIntent,'later');assert.ok(saved.days.every(d=>d.items.some(i=>i.place)));
 assert.equal(geocode,1,'confirmed city should not be re-geocoded by name');
});
