const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
const savedKey='wander.pip.itineraries.v1';
assert.ok(['127.0.0.1','localhost'].includes(new URL(base).hostname));
const original={id:'existing',name:'Osaka',destination:'Osaka, Japan',startDate:'2031-02-14',budget:200,currency:'JPY',days:[{items:[]}]};
const provider={name:'Dalian getaway',destination:'Dalian, China',startDate:'2031-03-16',budget:600,currency:'CNY',days:[{day:1,items:[{title:'Waterfront walk',time:'10:00',category:'Sightseeing'}]}]};
async function beginGuided(p){
 await p.getByRole('button',{name:'Ask Pip to plan',exact:true}).click();
 const wizard=p.getByRole('region',{name:'Plan a trip with Pip'});
 await wizard.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
 await wizard.getByRole('button',{name:'Next',exact:true}).click();
 await wizard.getByLabel('Destination',{exact:true}).fill('Dalian, China');
 await wizard.getByRole('button',{name:'Next',exact:true}).click();
 await wizard.getByLabel('Start date',{exact:true}).fill('2031-03-16');
 await wizard.getByRole('button',{name:'Next',exact:true}).click();
 await wizard.getByRole('button',{name:'2 days',exact:true}).click();
 await wizard.getByRole('button',{name:'Decide later',exact:true}).click();
}
const records=p=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)||'[]'),savedKey);
const seed=p=>p.addInitScript(({savedKey,original})=>{if(!localStorage.getItem(savedKey))localStorage.setItem(savedKey,JSON.stringify([original]));},{savedKey,original});
const browseLocally=async p=>{
 await p.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await p.route('**/api/events?*',r=>r.fulfill({json:{events:[],holidays:[]}}));
 await p.route('**/api/discover?*',r=>r.fulfill({json:{places:[]}}));
};
async function leaveAutomaticReview(p){
 const modal=p.getByRole('dialog',{name:'Plan the open time'});
 await modal.waitFor();
 await modal.getByRole('button',{name:'Close Pip draft'}).click();
 await modal.waitFor({state:'hidden'});
}
test('guided Pip review leaves chat, recovers after reload, saves once and keeps prior trips',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:390,height:840}});
 p.setDefaultTimeout(8000);await seed(p);await browseLocally(p);
 await p.goto(base+'/trip');
 await beginGuided(p);
 await p.waitForURL('**/trip/draft/*');
 await p.getByRole('heading',{name:'Review your trip',exact:true}).waitFor();
 assert.equal(await p.getByRole('complementary',{name:'Pip travel assistant'}).isVisible(),false);
 assert.deepEqual(await records(p),[original]);
 await leaveAutomaticReview(p);
 await p.getByRole('link',{name:'Back to My Trip',exact:true}).click();
 await p.reload();
 await p.getByRole('region',{name:'Trip drafts'}).getByRole('link',{name:'Continue Dalian, China draft'}).click();
 await p.getByRole('heading',{name:'Review your trip',exact:true}).waitFor();
 await p.getByText('From: Sydney, Australia',{exact:true}).waitFor();
 await p.getByRole('button',{name:'Save dates for manual planning',exact:true}).click();
 await p.waitForURL('**/trip/pip/*');
 await p.getByText('Trip saved',{exact:true}).waitFor();
 const [next,prior]=await records(p);
 assert.equal(next.destination,'Dalian, China');assert.equal(next.days.length,2);assert.deepEqual(prior,original);assert.match(p.url(),new RegExp(next.id+'$'));
 await p.goto(base+'/trip');
 assert.equal(await p.getByRole('region',{name:'Trip drafts'}).count(),0);
});
test('free-form result persists even when Pip is minimised while waiting',{timeout:20000},async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage();p.setDefaultTimeout(8000);
 await seed(p);await browseLocally(p);
 let reportStarted,deliver;
 const started=new Promise(resolve=>{reportStarted=resolve;});
 const responseReleased=new Promise(resolve=>{deliver=resolve;});
 await p.route('**/api/travel-agent',async r=>{reportStarted();await responseReleased;return r.fulfill({json:{answer:'Here is the plan.',itinerary:provider}});});
 await p.goto(base+'/trip');
 await p.getByRole('button',{name:'Ask Pip',exact:true}).click();
 const chat=p.getByRole('complementary',{name:'Pip travel assistant'});
 await chat.getByRole('textbox',{name:'Ask Pip'}).fill('Draft a Dalian route with a walk by the waterfront and one meal');
 await chat.getByRole('button',{name:'Send',exact:true}).click();
 await started;
 await chat.getByRole('button',{name:'Minimise Pip'}).click();
 deliver();
 await p.getByRole('region',{name:'Trip drafts'}).getByRole('link',{name:'Continue Dalian, China draft'}).waitFor();
 assert.match(p.url(),/\/trip$/);assert.deepEqual(await records(p),[original]);
 await p.reload();
 await p.getByRole('region',{name:'Trip drafts'}).getByRole('link',{name:'Continue Dalian, China draft'}).click();
 await p.getByText(/Waterfront walk/).waitFor();
 assert.equal(await p.getByRole('complementary',{name:'Pip travel assistant'}).isVisible(),false);
 const origin=p.getByRole('combobox',{name:'Departure city'});
 await origin.fill('Sydney');
 await p.getByRole('option',{name:'Sydney, Australia',exact:true}).click();
 await p.reload();
 await p.getByText(/Waterfront walk/).waitFor();
 assert.equal(await origin.inputValue(),'Sydney, Australia');
 assert.deepEqual(await records(p),[original],'confirming departure or refreshing never saves a journey');
 const savedDraft=await p.evaluate(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('wander.pip.review-draft.v1.')))));
 assert.equal(savedDraft.confirmedOrigin,'Sydney, Australia');
 assert.equal(savedDraft.plan.departureLocation.country,'AU');
 assert.equal(savedDraft.plan.departureLocation.zone,'Australia/Sydney');
 await p.getByRole('button',{name:'Discard draft',exact:true}).click();
 assert.deepEqual(await records(p),[original]);
 await p.getByRole('button',{name:'Keep draft',exact:true}).click();
 await p.getByText(/Waterfront walk/).waitFor();
});
test('blocked draft storage keeps the plan usable in memory for that tab',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage();p.setDefaultTimeout(8000);await browseLocally(p);
 await p.addInitScript(()=>{
  const write=Storage.prototype.setItem;
  Storage.prototype.setItem=function(key,value){if(key.startsWith('wander.pip.review-draft.v1.'))throw new Error('draft storage disabled');return write.call(this,key,value);};
 });
 await p.goto(base+'/trip');
 await beginGuided(p);
 await p.getByText(/browser couldn’t store the draft/).waitFor();
 await leaveAutomaticReview(p);
 await p.getByRole('link',{name:'Back to My Trip',exact:true}).click();
 await p.getByRole('region',{name:'Trip drafts'}).getByRole('link',{name:'Continue Dalian, China draft'}).click();
 await p.getByText('From: Sydney, Australia',{exact:true}).waitFor();
 await p.getByRole('button',{name:'Save dates for manual planning',exact:true}).click();
 await p.getByText('Trip saved',{exact:true}).waitFor();
 assert.equal((await records(p)).length,1);
});

for(const mode of ['manual','guided'])test('a saved-plan change outside the form requires a new '+mode+' review before saving',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:1280,height:850}});
 const p=await context.newPage();
 p.setDefaultTimeout(7500);await seed(p);await browseLocally(p);
 await p.goto(base+(mode==='manual'?'/trip#trip-starter':'/trip'));
 const form=p.getByRole('form',{name:'Create a starter itinerary'});
 async function review(){
  if(mode==='guided'){await beginGuided(p);await p.waitForURL('**/trip/draft/*');await leaveAutomaticReview(p);}
  else {
   await form.getByLabel('Destination',{exact:true}).fill('Dalian, China');
   await form.getByLabel('Start date',{exact:true}).fill('2031-03-16');
   if(!await form.getByLabel('Departure city',{exact:true}).inputValue())await form.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
   await form.getByRole('button',{name:'Review trip',exact:true}).click();
  }
  await p.getByRole('heading',{name:'Review your trip',exact:true}).waitFor();
 }
 await review();
 const alternative={...original,id:'parallel',name:'Dalian alternative',destination:'Dalian, China',currency:'CNY',startDate:'2031-03-17'};
 await p.evaluate(({key,rows})=>{
  const oldValue=localStorage.getItem(key),newValue=JSON.stringify(rows);
  localStorage.setItem(key,newValue);
  if(location.pathname.includes('/draft/'))window.dispatchEvent(new StorageEvent('storage',{key,oldValue,newValue,storageArea:localStorage}));
 },{key:savedKey,rows:[original,alternative]});
 const save=p.getByRole('button',{name:mode==='guided'?'Save dates for manual planning':'Save to My Trip',exact:true});
 await save.click();
 await p.getByRole('alert').filter({hasText:'Other saved trips changed on these dates.'}).waitFor();
 assert.deepEqual(await records(p),[original,alternative]);
 if(mode==='manual')await form.getByRole('button',{name:'Review trip',exact:true}).click();
 else await p.getByRole('button',{name:'Confirm updated trip dates',exact:true}).click();
 await p.getByRole('complementary',{name:'Overlapping trip dates'}).getByText(/same city/).waitFor();
 await save.click();
 await p.getByText('Trip saved',{exact:true}).waitFor();
 assert.deepEqual((await records(p)).slice(1),[original,alternative]);
});
