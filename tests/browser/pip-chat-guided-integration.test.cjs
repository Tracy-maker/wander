const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
if(!['localhost','127.0.0.1'].includes(base.hostname))throw Error('Local fixture required');
const tripKey='wander.pip.itineraries.v1',ledgerKey='wanderwhiz.trip.v1';
const prior={id:'manual-unchanged',source:'manual',name:'Original Osaka',destination:'Osaka, Japan',departureCity:'Melbourne, Australia',currency:'AUD',budget:500,startDate:'2030-01-01',days:[{id:'manual-day',items:[]}]};
const ledger={currency:'AUD',expenses:[{id:'paid-1',name:'Paid coffee',day:'2026-12-01',amount:500,currency:'AUD',category:'Food',itineraryId:prior.id}]};
async function open(t,agent){
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1280,height:950},reducedMotion:'reduce'});page.setDefaultTimeout(8000);
 await page.addInitScript(({tripKey,ledgerKey,prior,ledger})=>{
  if(!localStorage.getItem(tripKey))localStorage.setItem(tripKey,JSON.stringify([prior]));
  if(!localStorage.getItem(ledgerKey))localStorage.setItem(ledgerKey,JSON.stringify(ledger));
  Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:(_ok,deny)=>deny({code:1})}});
 },{tripKey,ledgerKey,prior,ledger});
 const calls={model:0,places:0};
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.pathname==='/api/travel-agent'){calls.model++;return agent(route,calls.model);}
  if(url.pathname==='/api/events')return route.fulfill({json:{events:[],holidays:[]}});
  if(url.pathname==='/api/discover'){
   calls.places++;
   const restaurant=url.searchParams.get('type')==='restaurants';
   return route.fulfill({json:{places:[{id:restaurant?'fixture-vegan':'fixture-park',name:restaurant?'Fixture vegan cafe':'Fixture park',latitude:35.677,longitude:139.65,kind:restaurant?'cafe':'park',source:'Fixture source',cuisine:restaurant?[{name:'vegan'}]:undefined,rating:null}]}});
  }
  if(url.hostname==='open.er-api.com')return route.fulfill({json:{result:'success',base_code:'USD',rates:{USD:1,AUD:1.5,JPY:150},time_last_update_unix:Math.floor(Date.now()/1000)-60}});
  return url.origin===base.origin?route.continue():route.abort();
 });
 await page.goto(new URL('/trip',base).href);
 await page.getByRole('button',{name:'Ask Pip',exact:true}).click();
 const chat=page.getByRole('complementary',{name:'Pip travel assistant'});
 const send=async text=>{await chat.getByRole('textbox',{name:'Ask Pip'}).fill(text);await chat.getByRole('button',{name:'Send',exact:true}).click();};
 const read=()=>page.evaluate(({tripKey,ledgerKey})=>({trips:JSON.parse(localStorage.getItem(tripKey)),ledger:JSON.parse(localStorage.getItem(ledgerKey))}),{tripKey,ledgerKey});
 return {page,chat,send,read,calls};
}
test('multiturn AI failure hands confirmed facts to existing guided review, then explicit save and reload preserve original trip and ledger',async t=>{
 const {page,chat,send,read,calls}=await open(t,(r,count)=>count===1?r.fulfill({json:{answer:'How many days is your trip?'}}):r.fulfill({status:504,json:{error:'timeout'}}));
 await send('Plan a trip to Tokyo, Japan from Melbourne, Australia starting 2031-03-20 for 2 travelers with AUD 2000, Money Saver, vegan food, museums and beaches, wheelchair access.');
 await chat.getByText('How many days is your trip?',{exact:false}).waitFor();
 await send('2 nights');
 await chat.getByText(/No trip draft came back/).waitFor();
 assert.equal((await read()).trips.length,1);assert.equal(calls.places,0);
 await chat.getByRole('button',{name:'Continue with guided planning (no AI)',exact:true}).click();
 const guide=chat.getByRole('region',{name:'Plan a trip with Pip'});
 await guide.getByText(/Destination: Tokyo, Japan.*From: Melbourne, Australia/).waitFor();
 assert.equal(await guide.getByLabel('Start date').inputValue(),'2031-03-20');
 assert.equal(await guide.getByRole('combobox',{name:'Travelers'}).inputValue(),'2');
 await guide.getByRole('button',{name:'Next',exact:true}).click();
 await guide.getByText(/3 days.*2 nights requested/).waitFor();
 await guide.getByText(/AUD 2000.*Money Saver/).waitFor();
 await guide.getByRole('button',{name:'Continue with these details'}).click();
 await page.waitForURL('**/trip/draft/*');
 await page.getByRole('heading',{name:'Review your trip'}).waitFor();
 assert.equal((await read()).trips.length,1);assert.equal(calls.model,2);
 const dialog=page.getByRole('dialog',{name:'Plan the open time'});
 await dialog.getByRole('heading',{name:'Review your draft'}).waitFor();
 await dialog.getByText('Fixture vegan cafe',{exact:true}).waitFor();
 assert.ok(calls.places>0);
 await dialog.getByRole('button',{name:/Add \d+ selected to draft/}).click();
 await page.reload();await page.getByText('From: Melbourne, Australia',{exact:true}).waitFor();
 const before=await read();
 await page.getByRole('button',{name:'Save to My Trip',exact:true}).click();await page.waitForURL('**/trip/pip/*');
 await page.reload();await page.getByRole('region',{name:'Itinerary',exact:true}).waitFor();
 const after=await read(),saved=after.trips.find(item=>item.id!==prior.id);
 assert.equal(saved.currency,'AUD');assert.equal(saved.budget,2000);assert.equal(saved.travelerCount,2);assert.equal(saved.days.length,3);
 assert.ok(saved.days.some(day=>day.items.some(item=>item.place?.id==='fixture-vegan')));
 assert.equal(saved.planningPreferences.food,'vegan');assert.deepEqual(saved.planningPreferences.sightInterests,['culture','outdoors']);
 assert.equal(saved.planningPreferences.accessibility,'step-free');assert.deepEqual(after.ledger,before.ledger);
 assert.equal(after.trips.find(item=>item.id===prior.id).budget,prior.budget);
});
test('chat-review origin is user confirmed and source-listing additions are opt-in without deleting model candidates',async t=>{
 const {runTravelAgent}=await import('../../server/travel-agent.mjs');
 const draft={destination:'Tokyo, Japan',departureCity:'Osaka, Japan',currency:'JPY',budget:999,days:[{items:[{title:'Model-only museum',time:'11:00',category:'Sightseeing',estimate:10}]}]};
 const {page,send,read,calls}=await open(t,r=>runTravelAgent(r.request().postDataJSON(),{complete:async()=>({content:JSON.stringify(draft)})}).then(result=>r.fulfill({json:result})));
 await send('Plan a 1-day trip to Tokyo, Japan from Melbourne, Australia starting 2031-03-20 with AUD 2000, vegan food and museums.');
 await page.waitForURL('**/trip/draft/*');
 await page.getByText(/AI candidate, check opening hours and access/).waitFor();
 assert.equal(await page.getByLabel('Departure city',{exact:true}).inputValue(),'Melbourne, Australia');
 assert.equal(calls.places,0);assert.equal((await read()).trips.length,1);
 await page.getByRole('button',{name:'Draft with Pip',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Plan the open time'});
 assert.equal(calls.places,0);
 await dialog.getByRole('button',{name:'Make a draft',exact:true}).click();
 await dialog.getByText('Fixture vegan cafe',{exact:true}).waitFor();
 assert.ok(calls.places>0);
 await dialog.getByRole('button',{name:/Add \d+ selected/}).click();
 await page.getByText('11:00 · Model-only museum',{exact:true}).waitFor();
 assert.equal((await read()).trips.length,1);
 await page.reload();await page.getByText('11:00 · Model-only museum',{exact:true}).waitFor();
 assert.equal(await page.getByLabel('Departure city',{exact:true}).inputValue(),'Melbourne, Australia');
 assert.equal(calls.model,1);
});
