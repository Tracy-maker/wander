const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local fixture only');
const key='wander.pip.itineraries.v1';
const b=(p,name)=>p.getByRole('button',{name,exact:true});
async function setup(t,destination,question,days){
 const {runTravelAgent}=await import('../../server/travel-agent.mjs');
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:1280,height:950}});p.setDefaultTimeout(12000);
 const requests=[];
 const modelDraft={destination,currency:'JPY',budget:999,startDate:'2031-05-01',days:Array.from({length:days},()=>({items:[{title:'Museum visit',time:'11:00',category:'Sightseeing',estimate:50},{title:'Local festival',time:'15:00',category:'Event',estimate:20}]}))};
 await p.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.pathname==='/api/travel-agent'){
   const input=r.request().postDataJSON();requests.push(input);
   return runTravelAgent(input,{complete:async()=>({content:JSON.stringify(modelDraft)})}).then(result=>r.fulfill({json:result}));
  }
  if(url.hostname==='open.er-api.com'){
   const now=Math.floor(Date.now()/1000)-3600;
   return r.fulfill({json:{result:'success',base_code:'USD',rates:{USD:1,AUD:1.5,JPY:150},time_last_update_unix:now,time_next_update_unix:now+86400}});
  }
  if(url.origin!==new URL(base).origin)return r.abort();
  if(url.pathname.startsWith('/api/'))return r.fulfill({status:503,json:{error:'fixture unavailable'}});
  return r.continue();
 });
 await p.goto(base+'/trip');await b(p,'Ask Pip').click();
 const chat=p.getByRole('complementary',{name:'Pip travel assistant'});
 const send=async text=>{await chat.getByRole('textbox',{name:'Ask Pip'}).fill(text);await b(chat,'Send').click();};
 await send(question);await p.waitForURL('**/trip/draft/*');
 return {p,requests,chat,send};
}
test('Scenario A: Sydney draft preserves AUD500, Money Saver and events evidence before explicit save',async t=>{
 const {p,requests}=await setup(t,'Sydney, Australia','Plan a 3-day trip to Sydney, Australia with AUD500, Beaches, Seafood, Museums, Local Events, Money Saver.',3);
 await p.getByText(/Budget style: Money Saver/i).waitFor();
 await p.getByText(/date and availability not verified/i).first().waitFor();
 assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]').length,key),0);
 await p.getByRole('region',{name:'Trip draft',exact:true}).getByLabel('Departure city',{exact:true}).fill('Melbourne, Australia');
 await b(p,'Save to My Trip').click();await p.waitForURL('**/trip/pip/*');
 const saved=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 assert.equal(saved[0].budget,500);assert.equal(saved[0].currency,'AUD');assert.equal(saved[0].days.length,3);assert.equal(saved[0].budgetAllocation.mode,'money-saver');
 assert.equal(requests.length,1);
 await p.reload();await p.getByRole('region',{name:'Itinerary',exact:true}).waitFor();
});
test('Japan: existing reference FX projection does not change the original AUD budget',async t=>{
 const {p,requests}=await setup(t,'Tokyo, Japan','Plan a 3-day trip to Tokyo, Japan with AUD 2,000 and museums.',3);
 await p.getByText(/JPY\s*200,000/).first().waitFor();
 await p.getByRole('region',{name:'Trip draft',exact:true}).getByLabel('Departure city',{exact:true}).fill('Melbourne, Australia');
 await b(p,'Save to My Trip').click();await p.waitForURL('**/trip/pip/*');
 const saved=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 assert.equal(saved[0].budget,2000);assert.equal(saved[0].currency,'AUD');assert.equal(requests.length,1);
});

test('Pip directs saved-trip simulation to the destination-local day without route or model calls',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:390,height:844},timezoneId:'Australia/Melbourne'});p.setDefaultTimeout(15000);
 await p.clock.setFixedTime(new Date('2031-03-15T19:00:00Z'));
 const plan={id:'pip-simulation',source:'manual',name:'Tokyo holiday',destination:'Tokyo, Japan',currency:'AUD',budget:2000,startDate:'2031-03-15',days:[{id:'d1',items:[]},{id:'d2',items:[]},{id:'d3',items:[]}]};
 await p.addInitScript(({key,plan})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify([plan]));localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',expenses:[{id:'receipt',name:'Accommodation',day:'2031-03-15',amount:205000,currency:'AUD',category:'Accommodation',itineraryId:plan.id}]}));},{key,plan});
 let paidRequests=0;
 await p.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(/\/api\/(?:travel-agent|route-estimate|route)/.test(url.pathname))paidRequests++;
  return url.origin!==new URL(base).origin?r.abort():url.pathname.startsWith('/api/')?r.fulfill({status:503,json:{}}):r.continue();
 });
 await p.goto(base+'/trip/pip/pip-simulation?date=2031-03-15');await b(p,'Ask Pip').click();
 const chat=p.getByRole('complementary',{name:'Pip travel assistant'});
 await chat.getByText(/recorded AUD spending alone is.*50.00 AUD over/i).waitFor();
 await chat.getByRole('textbox',{name:'Ask Pip'}).fill('What if it rains tomorrow?');await b(chat,'Send').click();
 await chat.getByText(/hypothetical alternative for 2031-03-17/).waitFor();
 await chat.getByRole('link',{name:'Review in What If'}).click();
 await p.waitForURL('**/trip/pip/pip-simulation?view=what-if&date=2031-03-17&pipScenario=rain');
 await p.getByRole('heading',{name:'Bad weather',exact:true}).waitFor();
 assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),[plan]);assert.equal(paidRequests,0);
});
