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
 await p.goto(base+'/trip/pip/pip-simulation?date=2031-03-15');await b(p.getByRole('navigation',{name:'Plan navigation'}),'Ask Pip').click();
 const chat=p.getByRole('complementary',{name:'Pip travel assistant'});
 await chat.getByText(/recorded AUD spending alone is.*50.00 AUD over/i).waitFor();
 await chat.getByRole('textbox',{name:'Ask Pip'}).fill('What if it rains tomorrow?');await b(chat,'Send').click();
 await chat.getByText(/hypothetical alternative for 2031-03-17/).waitFor();
 await chat.getByRole('link',{name:'Review in What If'}).click();
 await p.waitForURL('**/trip/pip/pip-simulation?view=what-if&date=2031-03-17&pipScenario=rain');
 await p.getByRole('heading',{name:'Bad weather',exact:true}).waitFor();
 assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),[plan]);assert.equal(paidRequests,0);
});

test('Pip draft keeps explicit calendar date and group, restores travel notes before save and labels estimates',async t=>{
 const q='Plan a 3-day trip to Tokyo, Japan starting 2031-03-20 for 4 travelers with AUD 2,000, Economy.';
 const {p,requests}=await setup(t,'Tokyo, Japan',q,3);
 const summary=p.getByRole('region',{name:'Trip draft',exact:true});
 await summary.getByText(/2031-03-20 to 2031-03-22/).waitFor();
 assert.equal(await summary.getByRole('combobox',{name:'Travelers'}).inputValue(),'4');
 await p.getByText('Location unverified',{exact:false}).first().waitFor();
 await p.getByText('Price unavailable',{exact:false}).first().waitFor();
 await summary.getByText('Travel notes (optional)',{exact:true}).click();
 await summary.getByRole('textbox',{name:'Accommodation or area'}).fill('Quiet area');
 await summary.getByRole('textbox',{name:'Transport (optional)'}).fill('Metro');
 if(process.env.PIP_RESTORE_SCREENSHOT_DIR){
  const path=require('node:path'),fs=require('node:fs');fs.mkdirSync(process.env.PIP_RESTORE_SCREENSHOT_DIR,{recursive:true});
  await p.screenshot({path:path.join(process.env.PIP_RESTORE_SCREENSHOT_DIR,'pip-restored-desktop.png'),fullPage:true});
  await p.setViewportSize({width:390,height:844});await p.screenshot({path:path.join(process.env.PIP_RESTORE_SCREENSHOT_DIR,'pip-restored-mobile.png'),fullPage:true});
  await p.setViewportSize({width:1280,height:950});
 }
 assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]').length,key),0);
 await p.reload();
 await summary.getByText('Travel notes (optional)',{exact:true}).click();
 assert.equal(await summary.getByRole('textbox',{name:'Accommodation or area'}).inputValue(),'Quiet area');
 assert.equal(await summary.getByRole('textbox',{name:'Transport (optional)'}).inputValue(),'Metro');
 await summary.getByLabel('Departure city',{exact:true}).fill('Melbourne, Australia');
 await b(p,'Save to My Trip').click();await p.waitForURL('**/trip/pip/*');
 const saved=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 assert.equal(saved[0].travelerCount,4);assert.equal(saved[0].startDate,'2031-03-20');assert.equal(saved[0].accommodation,'Quiet area');assert.equal(saved[0].transport,'Metro');
 assert.equal(saved[0].budget,2000);assert.equal(saved[0].currency,'AUD');assert.equal(requests.length,1);
});

test('Pip review edits one stop, rejects a conflict, reorders unscheduled stops, deletes and adjusts budget without regeneration',async t=>{
 const q='Plan a 3-day trip to Tokyo, Japan starting 2031-03-20 for 4 travelers with AUD 2,000, Economy.';
 const {p,requests}=await setup(t,'Tokyo, Japan',q,3);
 const summary=p.getByRole('region',{name:'Trip draft',exact:true});
 const day=p.getByRole('region',{name:'Review suggested stops'}).locator('details[data-scroll-item]').first();
 const museum=day.getByRole('listitem').filter({hasText:'Museum visit'}).first();
 await museum.getByLabel('Edit options for Museum visit').click();await museum.getByRole('button',{name:'Edit Museum visit'}).click();
 const editor=museum.getByRole('form',{name:'Edit stop',exact:true});
 await editor.getByLabel('Time (optional)',{exact:true}).fill('15:00');
 await b(editor,'Save stop').click();
 await p.getByText(/This time overlaps another stop/i).first().waitFor();
 await editor.getByLabel('Time (optional)',{exact:true}).fill('');
 await b(editor,'Save stop').click();await editor.waitFor({state:'hidden'});
 await museum.getByRole('button',{name:'Move later Museum visit'}).click();
 assert.match(await day.getByRole('listitem').first().textContent(),/Free time · check Agenda for events/);
 p.once('dialog',d=>d.accept());
 await day.getByLabel('Edit options for Free time · check Agenda for events').click();
 await day.getByRole('button',{name:'Remove Free time · check Agenda for events'}).click();
 await summary.getByText('Edit planned budget',{exact:true}).click();
 const budgetEditor=summary.getByRole('form',{name:'Edit planned budget'});
 await budgetEditor.getByLabel('Planned budget (AUD)').fill('1800');
 await b(budgetEditor,'Save planned budget').click();
 assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]').length,key),0);
 await summary.getByLabel('Departure city',{exact:true}).fill('Melbourne, Australia');
 await b(p,'Save to My Trip').click();await p.waitForURL('**/trip/pip/*');
 const saved=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 assert.equal(saved[0].budget,1800);assert.equal(saved[0].days[0].items.length,1);
 assert.equal(saved[0].days[0].items[0].title,'Museum visit');assert.equal(saved[0].days[0].items[0].time,'');
 assert.equal(saved[0].days[1].items.length,2);assert.equal(saved[0].days[2].items.length,2);assert.equal(requests.length,1);
});

test('an incorrect provider day count keeps the request and the previously reviewed draft intact',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:390,height:844}});p.setDefaultTimeout(12000);
 const oldKey='wander.pip.review-draft.v1.old-pip',old={id:'old-pip',kind:'chat',persistent:true,updated:1,plan:{destination:'Sydney, Australia',currency:'AUD',budget:500,startDate:'2031-03-20',days:[{items:[{title:'Museum',time:'',estimate:null}]}]}};
 await p.addInitScript(({oldKey,old})=>{if(!localStorage.getItem(oldKey))localStorage.setItem(oldKey,JSON.stringify(old));},{oldKey,old});
 let requests=0;
 await p.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.pathname==='/api/travel-agent'){requests++;return r.fulfill({json:{answer:'Draft ready',itinerary:{destination:'Tokyo, Japan',currency:'JPY',budget:10000,days:[{items:[{title:'Wrong-length day',time:'11:00',estimate:null}]}]}}});}
  if(url.origin!==new URL(base).origin)return r.abort();return url.pathname.startsWith('/api/')?r.fulfill({status:503,json:{}}):r.continue();
 });
 await p.goto(base+'/trip');await b(p,'Ask Pip').click();
 const chat=p.getByRole('complementary',{name:'Pip travel assistant'});
 const q='Draft a 3-day trip to Tokyo, Japan with JPY 10000 and museums.';
 await chat.getByRole('textbox',{name:'Ask Pip'}).fill(q);await b(chat,'Send').click();
 await chat.getByRole('button',{name:'Continue with guided planning (no AI)'}).waitFor();
 assert.equal(await chat.getByRole('textbox',{name:'Ask Pip'}).inputValue(),q);
 assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]').length,key),0);
 const rows=await p.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.startsWith('wander.pip.review-draft.v1.')));
 assert.deepEqual(rows,[[oldKey,JSON.stringify(old)]]);assert.equal(requests,1);
});

test('changing draft dates keeps overlapping stops and a recoverable original without a second model call',async t=>{
 const q='Plan a 3-day trip to Tokyo, Japan starting 2031-03-20 for 4 travelers with AUD 2,000, Economy.';
 const {p,requests}=await setup(t,'Tokyo, Japan',q,3);
 const summary=p.getByRole('region',{name:'Trip draft',exact:true});
 await summary.getByLabel('Departure city',{exact:true}).fill('Melbourne, Australia');
 await b(summary,'Change dates').click();
 const wizard=p.getByRole('region',{name:'Plan a trip with Pip'});
 await wizard.getByLabel('Start date',{exact:true}).fill('2031-03-21');
 await b(wizard,'Next').click();
 await b(wizard,'3 days').click();
 await b(wizard,'I have a budget').click();await b(wizard,'Next').click();
 await b(wizard,'Next').click();
 await p.getByText('Draft dates updated.').waitFor();
 const rows=await p.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.startsWith('wander.pip.review-draft.v1.')).map(([,v])=>JSON.parse(v)));
 assert.equal(rows.length,2);
 const current=rows.find(row=>row.plan.startDate==='2031-03-21');
 const retained=rows.find(row=>row.plan.startDate==='2031-03-20');
 assert.ok(current&&retained);
 assert.deepEqual(current.plan.days.map(day=>day.items.length),[2,2,0]);assert.deepEqual(retained.plan.days.map(day=>day.items.length),[2,2,2]);
 assert.equal(current.plan.travelerCount,4);assert.equal(current.plan.budget,2000);assert.equal(requests.length,1);
 assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]').length,key),0);
});

test('failed persistent backup refuses the date change rather than overwriting reviewed stops',async t=>{
 const {p,requests}=await setup(t,'Tokyo, Japan','Plan a 3-day trip to Tokyo, Japan starting 2031-03-20 for 4 travelers with AUD 2,000, Economy.',3);
 const draftKey=await p.evaluate(()=>Object.keys(localStorage).find(k=>k.startsWith('wander.pip.review-draft.v1.')));
 const summary=p.getByRole('region',{name:'Trip draft',exact:true});
 const departure=summary.getByLabel('Departure city',{exact:true});
 await departure.fill('Melbourne, Australia');
 await departure.blur();
 // An explicitly confirmed departure is now persisted before date editing.
 // Snapshot after that independent edit; failed backup must preserve every byte.
 await p.waitForFunction(k=>JSON.parse(localStorage.getItem(k)||'{}').confirmedOrigin==='Melbourne, Australia',draftKey);
 const original=await p.evaluate(k=>localStorage.getItem(k),draftKey);
 assert.ok(original);
 const originalPlan=JSON.parse(original).plan;
 assert.equal(originalPlan.departureCity,'Melbourne, Australia');
 assert.equal(originalPlan.startDate,'2031-03-20');
 assert.deepEqual(originalPlan.days.map(day=>day.items.length),[2,2,2]);
 await p.evaluate(key=>{
  const originalSet=Storage.prototype.setItem;
  Storage.prototype.setItem=function(k,v){
   if(k.startsWith('wander.pip.review-draft.v1.')&&k!==key)throw new DOMException('Fixture storage full','QuotaExceededError');
   return originalSet.call(this,k,v);
  };
 },draftKey);
 await b(summary,'Change dates').click();
 const wizard=p.getByRole('region',{name:'Plan a trip with Pip'});
 await wizard.getByLabel('Start date',{exact:true}).fill('2031-03-21');
 await b(wizard,'Next').click();await b(wizard,'3 days').click();await b(wizard,'I have a budget').click();await b(wizard,'Next').click();await b(wizard,'Next').click();
 await wizard.getByText(/Could not retain the previous draft/i).waitFor();
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),draftKey),original);
 assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]').length,key),0);
 assert.equal(requests.length,1);
});

test('client model ingress preserves honest budget and user-edited estimate even for a misleading server draft',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:390,height:844}});p.setDefaultTimeout(15000);
 const payload={destination:'Tokyo, Japan',budget:800,currency:'AUD',startDate:'2031-03-20',transport:'2-day subway pass guaranteed AUD10',days:[
  {items:[{title:'Museum visit',time:'11:00',category:'Sightseeing',estimate:75},{title:'Fictitious concert on 20 March 2031',time:'15:00',category:'Sightseeing',estimate:99}]},
  {items:[{title:'Lunch',time:'12:00',category:'Food',estimate:0}]}
 ]};
 let calls=0;
 await p.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.pathname==='/api/travel-agent'){calls++;return r.fulfill({json:{answer:'Draft ready',itinerary:payload}});}
  if(url.origin!==new URL(base).origin)return r.abort();
  return url.pathname.startsWith('/api/')?r.fulfill({status:503,json:{}}):r.continue();
 });
 await p.goto(base+'/trip');await b(p,'Ask Pip').click();
 const chat=p.getByRole('complementary',{name:'Pip travel assistant'});
 await chat.getByRole('textbox',{name:'Ask Pip'}).fill('Plan a 2-day trip to Tokyo, Japan starting 2031-03-20 for 2 travelers with total budget AUD 800, Balanced, museums.');
 await b(chat,'Send').click();await p.waitForURL('**/trip/draft/*');
 const summary=p.getByRole('region',{name:'Trip draft',exact:true});
 await summary.getByText(/Group budget: AUD 800/).waitFor();
 const first=p.getByRole('region',{name:'Review suggested stops'}).locator('details[data-scroll-item]').first();
 const museum=first.getByRole('listitem').filter({hasText:'Museum visit'}).first();
 await museum.getByText('Price unavailable',{exact:false}).waitFor();
 await first.getByText('Free time · check Agenda for events',{exact:false}).first().waitFor();
 assert.equal(await p.getByText('Fictitious concert on 20 March 2031',{exact:false}).count(),0);
 await summary.getByText('Travel notes (optional)',{exact:true}).click();
 assert.match(await summary.getByRole('textbox',{name:'Transport (optional)'}).inputValue(),/Check official fares/);
 await museum.getByLabel('Edit options for Museum visit').click();await museum.getByRole('button',{name:'Edit Museum visit'}).click();
 const editor=museum.getByRole('form',{name:'Edit stop',exact:true});
 await editor.getByLabel('Estimated cost (AUD, optional)',{exact:true}).fill('22');
 await b(editor,'Save stop').click();await editor.waitFor({state:'hidden'});
 await museum.getByText(/Estimated cost AUD 22/).waitFor();
 assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]').length,key),0);
 await summary.getByLabel('Departure city',{exact:true}).fill('Melbourne, Australia');
 await b(p,'Save to My Trip').click();await p.waitForURL('**/trip/pip/*');
 const [saved]=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 assert.equal(saved.budget,800);assert.equal(saved.currency,'AUD');
 assert.equal(saved.days[0].items[0].estimate,22);assert.equal(saved.days[0].items[1].estimate,null);
 assert.equal(saved.days[1].items[0].estimate,null);assert.equal(calls,1);
 await p.reload();await p.getByRole('region',{name:'Itinerary',exact:true}).waitFor();
});

test('date-only edit keeps the reviewed free budget, original currency, origin, city, preferences, name and notes',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:390,height:844}});p.setDefaultTimeout(12000);
 const city={name:'Ballina, Connacht, Ireland',country:'IE',zone:'Europe/Dublin',lat:54.114,lng:-9.151,providerId:'geonames:2966778',region:'Connacht'};
 const prefs={food:'local',sight:'culture',pace:'relaxed'};
 const draftId='global-integrity-draft',draftKey='wander.pip.review-draft.v1.'+draftId;
 const plan={name:'My Irish kitchen trip',destination:city.name,destinationCity:city,departureCity:'Melbourne, Australia',currency:'AUD',budget:0,budgetIntent:'free',travelerCount:2,planningPreferences:prefs,accommodation:'Hotel note',transport:'Train',startDate:'2031-05-10',days:[{id:'d1',items:[]},{id:'d2',items:[{id:'museum',title:'Local museum',time:'10:00',place:{id:'m',name:'Local museum',latitude:city.lat,longitude:city.lng},estimate:null}]}]};
 await p.addInitScript(({draftKey,draftId,plan,prefs})=>{if(!localStorage.getItem(draftKey))localStorage.setItem(draftKey,JSON.stringify({id:draftId,kind:'guided',updated:1,plan,preferences:prefs,persistent:true}));},{draftKey,draftId,plan,prefs});
 await p.route('**/*',r=>{const u=new URL(r.request().url());return u.origin!==new URL(base).origin?r.abort():u.pathname.startsWith('/api/')?r.fulfill({status:503,json:{}}):r.continue();});
 await p.goto(base+'/trip/draft/'+draftId);
 await b(p,'Change dates').click();const guide=p.getByRole('region',{name:'Plan a trip with Pip'});
 await guide.getByLabel('Start date',{exact:true}).fill('2031-05-11');await b(guide,'Next').click();await b(guide,'2 days').click();await b(guide,'Keep current budget').click();
 await p.getByText('Draft dates updated.').waitFor();
 await p.reload();await p.getByText('Budget: Free activities only',{exact:true}).waitFor();
 const updated=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).plan,draftKey);
 for(const field of ['name','destinationCity','departureCity','currency','budget','budgetIntent','travelerCount','planningPreferences','accommodation','transport'])assert.deepEqual(updated[field],plan[field],field);
 assert.equal(updated.days[0].items[0].id,'museum');
 await b(p,'Save to My Trip').click();await p.waitForURL('**/trip/pip/*');
 const saved=await p.evaluate(k=>JSON.parse(localStorage.getItem(k))[0],key);
 assert.deepEqual(saved.destinationCity,city);assert.deepEqual(saved.planningPreferences,prefs);assert.equal(saved.currency,'AUD');assert.equal(saved.budgetIntent,'free');
});
