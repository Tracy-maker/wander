const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
const origin=new URL(base).origin;
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local browser test required');
for(const width of [390,1280])test('budget targets persist and automatic AUD/JPY quote preserves original at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:840},timezoneId:'Australia/Melbourne'});
 let fetches=0;
 const now=new Date('2026-12-23T01:00:00Z');
 await page.clock.setFixedTime(now);
 await page.addInitScript(()=>{
  const plan={id:'test-budget',name:'Japan test',destination:'Tokyo, Japan',currency:'AUD',budget:2000,startDate:'2026-12-20',days:[{id:'d1',day:1,items:[{id:'i1',title:'Museum',category:'Sightseeing',time:'10:00',estimate:null}]},{id:'d2',day:2,items:[]}]};
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([plan]));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',expenses:[{id:'receipt',name:'Hotel',day:'2026-12-20',currency:'AUD',amount:210000,category:'Accommodation',itineraryId:plan.id}]}));
 });
 await page.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.hostname==='open.er-api.com'){fetches++;return r.fulfill({json:{result:'success',base_code:'USD',rates:{USD:1,AUD:1.5,JPY:150},time_last_update_unix:now.getTime()/1000-3600,time_next_update_unix:now.getTime()/1000+86400}});}
  return url.origin!==origin?r.abort():url.pathname.startsWith('/api/')?r.fulfill({status:503,json:{}}):r.continue();
 });
 await page.goto(base+'/trip/pip/test-budget?view=spending');
 await page.getByText('Budget guidance and targets',{exact:true}).click();
 const section=page.getByRole('region',{name:'Structured trip budget'});
 await section.getByText(/JPY\s*200,000/).waitFor();
 assert.equal(fetches,1);
 const spending=page.getByRole('region',{name:'My Spending',exact:true});await spending.getByRole('heading',{name:'Over budget in AUD',exact:true}).waitFor();await spending.locator('.ww-trip-balance-metric').getByText(/100\.00 AUD/).waitFor();
 await section.getByLabel('Budget mode').selectOption('money-saver');
 await section.getByRole('button',{name:'Save budget priorities'}).click();
 await section.getByText('Budget priorities saved. Activities and payments unchanged.').waitFor();
 const {plan,expenses}=await page.evaluate(()=>({plan:JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0],expenses:JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')).expenses}));
 assert.equal(plan.budget,2000);assert.equal(plan.currency,'AUD');assert.equal(plan.budgetAllocation.mode,'money-saver');
 assert.equal(plan.days[0].items[0].estimate,null);assert.equal(expenses.length,1);assert.equal(expenses[0].amount,210000);
 await section.getByText('Daily spending targets').click();
 await section.getByRole('list',{name:'Daily budget allocation'}).getByText(/Day 1/).waitFor();
});

test('manual trip automatically shows destination currency before saving, retaining original AUD',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844},timezoneId:'Australia/Melbourne'});page.setDefaultTimeout(15000);
 const now=new Date('2026-12-23T01:00:00Z');await page.clock.setFixedTime(now);
 let fetches=0;
 await page.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.hostname==='open.er-api.com'){fetches++;return r.fulfill({json:{result:'success',base_code:'USD',rates:{USD:1,AUD:1.5,JPY:150},time_last_update_unix:now.getTime()/1000-3600,time_next_update_unix:now.getTime()/1000+86400}});}
  if(url.origin!==origin)return r.abort();
  if(url.pathname==='/api/discover')return r.fulfill({json:{places:[{id:'test-park',name:'Tokyo Trial Garden',latitude:35.69,longitude:139.745,kind:'park',source:'OpenStreetMap'}]}});
  if(url.pathname.startsWith('/api/'))return r.fulfill({json:{places:[],cities:[]}});
  return r.continue();
 });
 await page.goto(base+'/attractions?destination=Tokyo&lat=35.68&lng=139.76');
 await page.getByRole('button',{name:'Explore Tokyo Trial Garden',exact:true}).click();
 await page.getByRole('dialog',{name:'Tokyo Trial Garden',exact:true}).getByRole('button',{name:'Add Tokyo Trial Garden to a trip',exact:true}).click();
 await page.getByRole('link',{name:'Create a trip with this place',exact:true}).click();
 const form=page.getByRole('form',{name:'Create a starter itinerary'});
 await form.getByLabel('Days',{exact:true}).fill('3');
 await form.getByLabel('Departure city',{exact:true}).fill('Melbourne, Australia');
 const budget=form.getByLabel('Budget choice');
 if(!await budget.isVisible())await form.getByText('Optional trip details',{exact:true}).click();
 await budget.selectOption('amount');
 await form.getByLabel('Budget currency').selectOption('AUD');
 await form.getByLabel('Planned amount',{exact:true}).fill('2000');
 await form.getByText(/JPY\s*200,000/).waitFor();
 assert.equal(fetches,1);
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 await page.getByText(/JPY\s*200,000/).last().waitFor();
 assert.equal(fetches,1,'review reuses original reference rate');
 await page.getByRole('button',{name:'Save to My Trip',exact:true}).click();
 await page.waitForURL('**/trip/pip/*');
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0]);
 assert.equal(saved.budget,2000);assert.equal(saved.currency,'AUD');
});
