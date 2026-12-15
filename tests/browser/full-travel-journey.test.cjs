const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');

test('a guest can discover a place, plan a day, record a real visit and spending, and revisit the archived trip',async t=>{
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844},timezoneId:'Australia/Melbourne'});
 page.setDefaultTimeout(12000);
 await page.clock.setFixedTime(new Date('2027-04-12T10:30:00Z'));
 await page.addInitScript(()=>{if(!localStorage.getItem('wanderwhiz.trip.v1'))localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',currencyManual:true}));});
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin!==new URL(base).origin)return route.abort();
  if(u.pathname==='/api/discover')return route.fulfill({json:{places:[{id:'fixture-garden',name:'Tokyo Pocket Garden',kind:'park',latitude:35.684,longitude:139.679,source:'Fixture'}]}});
  if(u.pathname==='/api/city-guide')return route.fulfill({json:{places:[],cities:[]}});
  if(u.pathname==='/api/events')return route.fulfill({json:{events:[],sources:[]}});
  return route.continue();
 });

 await page.goto(base+'/trip#trip-starter');
 const create=page.getByRole('form',{name:'Create a starter itinerary'});
 await create.getByLabel('Destination',{exact:true}).fill('Tokyo');
 await create.getByLabel('Start date',{exact:true}).fill('2027-04-12');
 await create.getByLabel('Days',{exact:true}).fill('1');
 await create.getByRole('button',{name:'Review trip',exact:true}).click();
 await page.getByRole('button',{name:'Save to My Trip',exact:true}).click();
 await page.waitForURL('**/trip/pip/*');
 const tripUrl=page.url();
 await page.getByRole('heading',{name:'Day 1 · 2027-04-12',exact:true}).waitFor();
 await page.getByRole('button',{name:'Weather for this day',exact:true}).waitFor();
 await page.getByRole('link',{name:'Explore Tokyo',exact:true}).click();
 await page.getByRole('button',{name:'Explore Tokyo Pocket Garden',exact:true}).click();
 await page.getByRole('dialog',{name:'Tokyo Pocket Garden',exact:true}).getByRole('button',{name:'Add Tokyo Pocket Garden to a trip',exact:true}).click();
 const add=page.getByRole('dialog',{name:'Add to a trip',exact:true});
 await add.getByRole('button',{name:'Add to day',exact:true}).click();
 await add.getByRole('link',{name:'Open this day',exact:true}).click();
 await page.getByRole('heading',{name:'Tokyo Pocket Garden',exact:true}).waitFor();
 await page.getByRole('button',{name:/^Show on map: /}).waitFor();

 const lifecycle=page.getByRole('region',{name:'Trip status',exact:true});
 await page.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'My Memories',exact:true}).click();
 await lifecycle.getByRole('button',{name:'Start trip',exact:true}).click();
 await page.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'My Plan',exact:true}).click();
 await page.getByText('Where did you go today?',{exact:true}).click();
 await page.getByRole('checkbox',{name:'Tokyo Pocket Garden',exact:true}).check();
 await page.getByRole('button',{name:'Mark day reviewed',exact:true}).click();

 await page.getByText('Plan settings',{exact:true}).click();
 await page.getByRole('link',{name:'View trip budget',exact:true}).click();
 const budgets=page.getByRole('region',{name:'Trip budgets',exact:true});
 await budgets.getByLabel('Planned budget (JPY)',{exact:true}).fill('5000');
 await budgets.getByRole('button',{name:'Save planned budget',exact:true}).click();
 await budgets.getByText('Budget saved: JPY 5,000.',{exact:true}).waitFor();
 const log=page.getByRole('form',{name:'Log an expense',exact:true});
 await log.getByLabel('Expense currency',{exact:true}).selectOption('JPY');
 await log.getByLabel('Expense itinerary',{exact:true}).selectOption({label:'Tokyo adventure · Tokyo, Japan'});
 await log.getByLabel('Expense category',{exact:true}).selectOption('Tickets');
 await log.getByLabel('Expense type',{exact:true}).selectOption('Park admission');
 await log.getByLabel('Expense amount',{exact:true}).fill('150');
 await log.getByRole('button',{name:'Add expense',exact:true}).click();
 await budgets.getByText(/Remaining against linked spending/).waitFor();
 await budgets.getByRole('link',{name:'Open plan',exact:true}).click();
 await page.waitForURL(tripUrl);

 await page.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'My Memories',exact:true}).click();
 await lifecycle.getByRole('button',{name:'End trip',exact:true}).click();
 await lifecycle.getByRole('button',{name:'Finish & archive',exact:true}).click();
 const report=page.getByRole('region',{name:'Trip summary',exact:true});
 await report.getByText('1 visit recorded · 0 planned stops not marked visited',{exact:true}).waitFor();
 await page.reload();
 await report.getByRole('link',{name:'See linked trip spending',exact:true}).click();
 await budgets.getByText(/Archived planned budget/).waitFor();
 await budgets.getByText(/Remaining against linked spending/).waitFor();
 assert.equal(await budgets.getByRole('button',{name:'Save planned budget',exact:true}).count(),0);
 const ledger=await page.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')));
 assert.deepEqual(ledger.expenses.map(e=>[e.currency,e.amount,e.name]),[['JPY',150,'Park admission']]);
});
