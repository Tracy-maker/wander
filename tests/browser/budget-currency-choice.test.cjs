const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
const browserOpts=process.env.WW_TEST_CHROMIUM?{executablePath:process.env.WW_TEST_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage']}:{};
const now=new Date('2026-12-25T01:00:00Z');
async function setup(t,width){
 const b=await chromium.launch(browserOpts);t.after(()=>b.close());
 const p=await b.newPage({viewport:{width,height:900},timezoneId:'Australia/Melbourne',reducedMotion:'reduce'});
 p.setDefaultTimeout(12000);await p.clock.setFixedTime(now);
 await p.addInitScript(()=>{
  window.budgetGeoCalls=0;window.budgetGeoMode='hold';
  Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:(ok,err)=>{
   window.budgetGeoCalls++;window.finishBudgetGeo=()=>ok({coords:{latitude:52.52,longitude:13.405}});window.denyBudgetGeo=()=>err({code:1});
  }}});
 });
 const calls={fx:0,location:0,ai:0};
 let source='device location';
 await p.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='open.er-api.com'){
   calls.fx++;
   return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{result:'success',base_code:'USD',rates:{USD:1,EUR:1,JPY:150,EGP:50,KES:130,CNY:7.5,AUD:1.5},time_last_update_unix:now.getTime()/1000-3600,time_next_update_unix:now.getTime()/1000+86400}});
  }
  if(u.origin!==base.origin)return r.abort();
  if(u.pathname==='/api/trip-location'){calls.location++;assert.ok(u.searchParams.has('lat')&&u.searchParams.has('lng'));return r.fulfill({json:{country:'DE',currency:'EUR',source}});}
  if(u.pathname==='/api/travel-agent'){calls.ai++;return r.fulfill({status:503,json:{}});}
  if(u.pathname.startsWith('/api/'))return r.fulfill({status:503,json:{}});
  return r.continue();
 });
 return {p,calls,budgetGeoCalls:()=>p.evaluate(()=>window.budgetGeoCalls),networkSource:()=>{source='approximate network location';}};
}
async function manualForm(p,origin,destination){
 await p.goto(base.origin+'/trip#trip-starter');
 const form=p.getByRole('form',{name:'Create a starter itinerary'});
 await form.getByLabel('Departure city',{exact:true}).fill(origin);
 await form.getByLabel('Destination',{exact:true}).fill(destination);
 await form.getByLabel('Start date',{exact:true}).fill('2027-03-10');
 if(!await form.getByLabel('Budget choice').isVisible())await form.getByText('Optional trip details',{exact:true}).click();
 await form.getByLabel('Budget choice').selectOption('amount');
 return form;
}
async function guided(p,origin,destination){
 await p.goto(base.origin+'/trip');
 await p.getByRole('button',{name:'Ask Pip to plan',exact:true}).click();
 const pip=p.getByRole('complementary',{name:'Pip travel assistant'});
 await pip.getByLabel('Departure city',{exact:true}).fill(origin);
 const next=pip.getByRole('button',{name:'Next',exact:true});
 await next.click();
 await pip.getByRole('combobox',{name:'Destination'}).fill(destination);await next.click();
 await pip.getByLabel('Start date',{exact:true}).fill('2027-03-10');await next.click();
 await pip.getByRole('button',{name:'2 days',exact:true}).click();
 await pip.getByRole('button',{name:'I have a budget',exact:true}).click();
 return {pip,next};
}
for(const width of [390,1280])test('manual trip uses confirmed origin suggestion, explicit selection survives destination/origin edits and retains original currency at '+width,async t=>{
 const {p,calls,budgetGeoCalls}=await setup(t,width);
 const form=await manualForm(p,'Berlin, Germany','Tokyo, Japan');
 const code=form.getByLabel('Budget currency',{exact:true}),amount=form.getByLabel('Planned amount',{exact:true});
 assert.equal(await code.inputValue(),'EUR');
 await form.getByText(/Suggested from your departure country: EUR/).waitFor();
 assert.equal(await budgetGeoCalls(),0);assert.deepEqual(calls,{fx:0,location:0,ai:0});
 for(const c of ['EGP','KES','CNY','EUR','JPY'])assert.equal(await code.locator('option[value="'+c+'"]').count(),1);
 await amount.fill('1000');
 await form.getByText(/JPY\s*150,000/).waitFor();
 assert.equal(calls.fx,1);
 await form.getByLabel('Destination',{exact:true}).fill('Cairo, Egypt');
 await form.getByText(/EGP\s*50,000/).waitFor();
 assert.equal(await code.inputValue(),'EUR');assert.equal(await amount.inputValue(),'1000');assert.equal(calls.fx,1);
 await code.selectOption('CNY');
 assert.equal(await amount.inputValue(),'');await form.getByText(/Currency changed.*CNY/).waitFor();await amount.fill('1000');
 await form.getByLabel('Departure city',{exact:true}).fill('Nairobi, Kenya');
 await form.getByLabel('Destination',{exact:true}).fill('Tokyo, Japan');
 await form.getByText(/JPY\s*20,000/).waitFor();
 assert.equal(await code.inputValue(),'CNY');assert.equal(await amount.inputValue(),'1000');assert.equal(calls.fx,1);
 assert.equal(await budgetGeoCalls(),0);assert.equal(calls.location,0);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(process.env.WW_BUDGET_CURRENCY_SHOTS)await form.locator('.ww-starter-optional-fields').first().screenshot({path:process.env.WW_BUDGET_CURRENCY_SHOTS+'/manual-'+width+'.png',animations:'disabled'});
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 await p.getByText('Budget: CNY 1000',{exact:true}).waitFor();
 await p.getByRole('button',{name:'Save to My Trip',exact:true}).click();await p.waitForURL('**/trip/pip/*');
 const saved=await p.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0]);
 assert.equal(saved.currency,'CNY');assert.equal(saved.budget,1000);assert.equal(calls.ai,0);
});
for(const width of [390,1280])test('guided Pip confirms origin currency or manual choice, shows destination estimate and retains it after destination edits at '+width,async t=>{
 const {p,calls,budgetGeoCalls}=await setup(t,width);
 const {pip,next}=await guided(p,'Cairo, Egypt','Nairobi, Kenya');
 const code=pip.getByLabel('Budget currency',{exact:true});
 assert.equal(await code.inputValue(),'EGP');await pip.getByText(/Suggested from your departure country: EGP/).waitFor();
 assert.equal(await budgetGeoCalls(),0);assert.deepEqual(calls,{fx:0,location:0,ai:0});
 if(process.env.WW_BUDGET_CURRENCY_SHOTS)await pip.screenshot({path:process.env.WW_BUDGET_CURRENCY_SHOTS+'/guided-choice-'+width+'.png',animations:'disabled'});
 await pip.getByRole('button',{name:'Use my current-location currency'}).click();assert.equal(await budgetGeoCalls(),1);
 await p.evaluate(()=>window.finishBudgetGeo());await pip.getByText(/Current-location currency: EUR/).waitFor();assert.equal(await code.inputValue(),'EUR');
 await next.click();await pip.getByLabel('Planned amount (EUR)').fill('750');
 await pip.getByRole('button',{name:'Back',exact:true}).click();await code.selectOption('CNY');
 await pip.getByText(/Currency changed.*CNY/).waitFor();await next.click();
 assert.equal(await pip.getByLabel('Planned amount (CNY)').inputValue(),'');
 await pip.getByLabel('Planned amount (CNY)').fill('1000');
 await pip.getByRole('button',{name:'Back',exact:true}).click();
 for(let i=0;i<4;i++)await pip.getByRole('button',{name:'Back',exact:true}).click();
 await pip.getByRole('combobox',{name:'Destination'}).fill('Tokyo, Japan');await next.click();
 await next.click();await pip.getByRole('button',{name:'2 days',exact:true}).click();await pip.getByRole('button',{name:'I have a budget',exact:true}).click();
 assert.equal(await code.inputValue(),'CNY');
 await next.click();
 assert.equal(await pip.getByLabel('Planned amount (CNY)',{exact:true}).inputValue(),'1000');
 await pip.getByText(/JPY\s*20,000/).waitFor();assert.equal(calls.fx,1);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(process.env.WW_BUDGET_CURRENCY_SHOTS)await pip.screenshot({path:process.env.WW_BUDGET_CURRENCY_SHOTS+'/guided-'+width+'.png',animations:'disabled'});
 await next.click();await p.waitForURL('**/trip/draft/*');
 await p.getByText('Budget: CNY 1000',{exact:true}).waitFor();
 assert.equal(calls.fx,1);assert.equal(calls.ai,0);assert.equal(calls.location,1);
});
test('explicit current-location budget lookup works; manual selection cancels late device result with no extra lookup',async t=>{
 const {p,calls,budgetGeoCalls}=await setup(t,390);
 const form=await manualForm(p,'Cairo, Egypt','Tokyo, Japan');
 const code=form.getByLabel('Budget currency',{exact:true}),locate=form.getByRole('button',{name:'Use my current-location currency'});
 assert.equal(await code.inputValue(),'EGP');assert.equal(await budgetGeoCalls(),0);assert.equal(calls.location,0);
 await locate.click();assert.equal(await budgetGeoCalls(),1);
 await form.getByLabel('Planned amount',{exact:true}).fill('500');
 await p.evaluate(()=>window.finishBudgetGeo());
 await form.getByText(/Current-location currency: EUR/).waitFor();assert.equal(await code.inputValue(),'EUR');assert.equal(calls.location,1);assert.equal(await form.getByLabel('Planned amount',{exact:true}).inputValue(),'');await form.getByText(/Currency changed.*EUR/).waitFor();
 await locate.click();assert.equal(await budgetGeoCalls(),2);
 await code.selectOption('KES');await p.evaluate(()=>window.finishBudgetGeo());
 assert.equal(await code.inputValue(),'KES');assert.equal(calls.location,1);
 await locate.click();await p.evaluate(()=>window.denyBudgetGeo());
 await form.getByText(/could not be confirmed/).waitFor();assert.equal(await code.inputValue(),'KES');assert.equal(calls.location,1);
});
test('guided same origin/destination currency does not call FX or render a duplicate conversion; network-derived location is rejected',async t=>{
 const {p,calls,budgetGeoCalls,networkSource}=await setup(t,1280);
 const {pip,next}=await guided(p,'Berlin, Germany','Munich, Germany');
 const code=pip.getByLabel('Budget currency',{exact:true});
 assert.equal(await code.inputValue(),'EUR');assert.equal(await budgetGeoCalls(),0);
 networkSource();await pip.getByRole('button',{name:'Use my current-location currency'}).click();
 await p.evaluate(()=>window.finishBudgetGeo());await pip.getByText(/could not be confirmed/).waitFor();
 assert.equal(await code.inputValue(),'EUR');assert.equal(calls.location,1);
 await next.click();await pip.getByLabel('Planned amount (EUR)',{exact:true}).fill('1000');
 assert.equal(await pip.getByLabel('Destination currency budget').count(),0);assert.equal(calls.fx,0);
 await next.click();await p.waitForURL('**/trip/draft/*');
 await p.getByText('Budget: EUR 1000',{exact:true}).waitFor();
 assert.equal(await p.getByLabel('Destination currency budget').count(),0);
 assert.equal(await p.getByRole('region',{name:'Suggested daily spending range'}).getByText('Local currency',{exact:true}).count(),0);
 assert.equal(calls.fx,0);assert.equal(calls.ai,0);
});
test('manual unknown origin requires currency before entering amount; same-currency plan makes zero FX requests and original receipt survives',async t=>{
 const {p,calls,budgetGeoCalls}=await setup(t,390);
 await p.addInitScript(()=>{if(!localStorage.getItem('wanderwhiz.trip.v1'))localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'JPY',currencyManual:true,expenses:[{id:'fx-history',name:'Historic meal',day:'2026-12-24',currency:'JPY',amount:2500,category:'Food'}]}));});
 const form=await manualForm(p,'','Tokyo, Japan');
 const code=form.getByLabel('Budget currency',{exact:true}),amount=form.getByLabel('Planned amount',{exact:true});
 assert.equal(await code.inputValue(),'');assert.equal(await amount.isDisabled(),true);
 await code.selectOption('JPY');await amount.fill('12000');
 await form.getByLabel('Departure city',{exact:true}).fill('Berlin, Germany');
 assert.equal(await code.inputValue(),'JPY');assert.equal(await amount.inputValue(),'12000');
 assert.equal(await form.getByLabel('Destination currency budget').count(),0);assert.equal(calls.fx,0);assert.equal(calls.location,0);assert.equal(await budgetGeoCalls(),0);
 await form.getByRole('button',{name:'Review trip',exact:true}).click();await p.getByText('Budget: JPY 12000',{exact:true}).waitFor();
 await p.getByRole('button',{name:'Save to My Trip',exact:true}).click();await p.waitForURL('**/trip/pip/*');
 const stored=await p.evaluate(()=>({plan:JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0],receipt:JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')).expenses.find(e=>e.id==='fx-history')}));
 assert.equal(stored.plan.currency,'JPY');assert.equal(stored.plan.budget,12000);assert.equal(stored.receipt.currency,'JPY');assert.equal(stored.receipt.amount,2500);assert.equal(calls.fx,0);
});
