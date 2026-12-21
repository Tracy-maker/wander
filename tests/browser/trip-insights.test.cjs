const {revealReceiptDetails}=require('./receipt-details.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');

test('mobile My Trip reviews explicit archives and charts locally recorded amounts without mixing currencies',async t=>{
 const executablePath=process.env.WANDER_TEST_CHROMIUM;
 const browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{})});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,deviceScaleFactor:2,hasTouch:true});
 page.setDefaultTimeout(8000);
 const calledAnalytics=[],errors=[];
 page.on('request',request=>{if(/analytics|telemetry|collect|segment|posthog|sentry/i.test(new URL(request.url()).pathname))calledAnalytics.push(request.url());});
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
 await page.addInitScript(()=>{
  if(sessionStorage.getItem('trip-insights-fixtures'))return;
  sessionStorage.setItem('trip-insights-fixtures','1');
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([
   {id:'osaka',destination:'Osaka',name:'Osaka weekend',currency:'JPY',budget:10000,startDate:'2026-01-03',days:[{items:[{id:'park',title:'Park',time:'10:00'},{id:'museum',title:'Museum',time:'14:30'}]}]},
   {id:'sydney',destination:'Sydney',name:'Sydney weekend',currency:'AUD',budget:100,startDate:'2026-01-03',days:[{items:[]}]},
  ]));
  localStorage.setItem('wander.trip.lifecycle.v1.osaka',JSON.stringify({stage:'finished',finishedOn:'2026-01-03',report:{from:'2026-01-03',to:'2026-01-03',days:1,planned:2,unconfirmed:1},visits:[{id:'park',title:'Park',date:'2026-01-03'}],reviewedDates:['2026-01-03']}));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',currencyManual:true,expenses:[
   {id:'jpy',name:'Museum ticket',amount:10200,category:'Tickets',currency:'JPY',day:'2026-01-03',itineraryId:'osaka'},
   {id:'aud',name:'Food',amount:1750,category:'Food',currency:'AUD',day:'2026-01-03',itineraryId:'osaka'},
   {id:'unlinked',name:'Unlinked',amount:5000,category:'Food',currency:'JPY',day:'2026-01-03'},
   {id:'december',name:'Coffee',amount:420,category:'Food',currency:'AUD',day:'2025-12-31'},
  ]}));
 });
 await page.goto(base+'/trip');
 const snapshot=()=>page.evaluate(()=>['wander.pip.itineraries.v1','wanderwhiz.trip.v1','wander.trip.lifecycle.v1.osaka'].map(key=>localStorage.getItem(key)));
 const original=await snapshot();
 const history=page.getByRole('region',{name:'Trip history',exact:true});
 await history.locator('summary').click();
 await history.getByText('1 of 2 saved trips archived',{exact:true}).waitFor();
 await history.getByRole('list',{name:'Archived trip totals'}).getByText('1 of 2 planned stops marked visited').waitFor();
 assert.match(await history.getByRole('link',{name:'Osaka weekend'}).getAttribute('href'),/\/trip\/pip\/osaka$/);

 await page.getByRole('navigation',{name:'My Trip sections'}).getByRole('link',{name:'Daily Spending',exact:true}).click();
 const spending=page.getByRole('region',{name:'Spending insights',exact:true});
 const nav=page.getByRole('navigation',{name:'Daily Spending views'});
 const insightsTab=nav.getByRole('link',{name:'Insights'});
 assert.equal(await spending.isVisible(),false);
 await insightsTab.focus();
 await insightsTab.press('Enter');
 await spending.getByRole('heading',{name:'Spending Breakdown',exact:true}).waitFor();
 assert.equal(await insightsTab.getAttribute('aria-current'),'page');
 assert.equal(await page.getByRole('region',{name:'Daily log',exact:true}).isVisible(),false);
 await spending.getByLabel('Insight currency',{exact:true}).selectOption('JPY');
 await spending.getByRole('region',{name:'Monthly recorded spending'}).getByText(/15,200/).waitFor();
 const table=spending.getByRole('table',{name:/Spending by category/});
 assert.match(await table.innerText(),/Tickets[\s\S]*10,200[\s\S]*67%/);
 assert.match(await table.innerText(),/Food[\s\S]*5,000[\s\S]*33%/);
 await spending.getByText('Compare months',{exact:true}).click();
 await spending.getByLabel('Trend category',{exact:true}).selectOption('Tickets');
 await spending.getByRole('region',{name:'Spending across months'}).getByText(/10,200/).waitFor();
 assert.match(await table.innerText(),/Food[\s\S]*5,000[\s\S]*33%/);
 const comparison=page.getByRole('region',{name:'Cross-trip budget comparison'});
 assert.equal(await comparison.isVisible(),false);
 await nav.getByRole('link',{name:'Trip Budgets',exact:true}).click();
 assert.equal(await spending.isVisible(),false);
 await comparison.getByLabel('Budget comparison currency').selectOption('JPY');
 await comparison.getByText('Over budget',{exact:true}).waitFor();
 const yen=await comparison.innerText();
 assert.match(yen,/10,000/);assert.match(yen,/10,200/);assert.match(yen,/200/);
 assert.doesNotMatch(yen,/15,200|17\.50|Sydney/);
 await comparison.getByLabel('Budget comparison currency').selectOption('AUD');
 assert.match(await comparison.innerText(),/Not set in this currency[\s\S]*17\.50/);
 assert.match(await comparison.innerText(),/Sydney weekend[\s\S]*100\.00[\s\S]*None logged/);
 await insightsTab.click();
 assert.equal(await spending.getByLabel('Insight currency').inputValue(),'JPY');
 await spending.getByLabel('Insight currency',{exact:true}).selectOption('AUD');
 await spending.getByLabel('Trend category',{exact:true}).selectOption('Food');
 await spending.getByLabel('Month',{exact:true}).selectOption('2025-12');
 await spending.getByRole('region',{name:'Monthly recorded spending'}).getByText(/4\.20/).waitFor();

 assert.equal(await spending.evaluate(e=>e.scrollWidth<=e.clientWidth+2),true);
 assert.deepEqual(await snapshot(),original);
 assert.deepEqual(calledAnalytics,[]);
 assert.deepEqual(errors,[]);

 // Losing the network after loading the planner must not block a local
 // expense or change older rows. Check it in the UI and after reload.
 await page.context().setOffline(true);
 await page.getByRole('link',{name:'Log an expense',exact:true}).click();
 const form=page.getByRole('form',{name:'Log an expense'});
 await form.getByLabel('Expense currency').selectOption('AUD');
 await revealReceiptDetails(form);await form.getByLabel('Expense itinerary').selectOption('');
 await revealReceiptDetails(form);await form.getByLabel('Purchase name').fill('Offline fixture snack');
 await form.getByLabel('Expense amount').fill('12.34');
 await form.evaluate(element=>{element.requestSubmit();element.requestSubmit();});
 await page.getByText('Expense added.',{exact:true}).waitFor();
 const totals=page.getByRole('group',{name:'Recorded totals in original currencies'});
 await totals.getByText('AUD',{exact:true}).waitFor();
 const readExpenses=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')).expenses);
 const afterOffline=await readExpenses();
 const receipt=afterOffline.find(row=>row.name==='Offline fixture snack');
 assert.equal(receipt?.amount,1234);
 assert.equal(receipt?.currency,'AUD');
 assert.equal(JSON.parse(original[1]).expenses.length+1,afterOffline.length);
 assert.deepEqual(afterOffline.filter(row=>row.id!==receipt.id),JSON.parse(original[1]).expenses);
 await page.context().setOffline(false);
 await page.goto(base+'/trip#trip-spending');
 assert.deepEqual(await readExpenses(),afterOffline);
 assert.deepEqual(errors,[]);
});

test('unreadable local favorites and spending stay untouched on reload',async t=>{
 const executablePath=process.env.WANDER_TEST_CHROMIUM;
 const browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{})});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:375,height:812}});
 await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
 await page.addInitScript(()=>{
  if(sessionStorage.getItem('damaged-record-fixture'))return;
  sessionStorage.setItem('damaged-record-fixture','1');
  localStorage.setItem('wanderwhiz.trip.v1','{"saved":[');
 });
 const verify=async(expected)=>{
  await page.getByRole('alert').filter({hasText:'The original copy has been kept'}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Add expense',exact:true}).isEnabled(),false);
  assert.equal(await page.evaluate(()=>localStorage.getItem('wanderwhiz.trip.v1')),expected);
 };
 await page.goto(base+'/trip#trip-spending');
 await verify('{"saved":[');
 await page.reload();
 await verify('{"saved":[');
 const packed='{"expenses":{"futureShape":[]}}';
 await page.evaluate(value=>localStorage.setItem('wanderwhiz.trip.v1',value),packed);
 await page.reload();
 await verify(packed);
 const unfinished=JSON.stringify({currency:'AUD',expenses:[{id:'unreadable-legacy-record',name:'Not parsed',amount:'unsupported',day:'2026-12-13',category:'Food'}]});
 await page.evaluate(value=>localStorage.setItem('wanderwhiz.trip.v1',value),unfinished);
 await page.reload();
 await verify(unfinished);
});

test('browser write refusal keeps expense input and does not say saved',async t=>{
 const executablePath=process.env.WANDER_TEST_CHROMIUM;
 const browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{})});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:375,height:812}});
 await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
 await page.addInitScript(()=>{
  const key='wanderwhiz.trip.v1';
  localStorage.setItem(key,JSON.stringify({currency:'AUD',currencyManual:true,saved:[],days:{},budget:0,budgets:{},expenses:[]}));
  const storage=Storage.prototype.setItem;
  Storage.prototype.setItem=function(k,v){if(k===key&&JSON.parse(v).expenses.length>0)throw new DOMException('Fixture: storage refused the write','QuotaExceededError');return storage.call(this,k,v);};
 });
 await page.goto(base+'/trip#trip-spending');
 const form=page.getByRole('form',{name:'Log an expense'});
 await revealReceiptDetails(form);await form.getByLabel('Purchase name').fill('Fixture receipt');
 await form.getByLabel('Expense amount').fill('12.34');
 await form.getByRole('button',{name:'Add expense'}).click();
 await page.getByText('Expense could not be saved. Your input is still here.',{exact:true}).waitFor();
 assert.equal(await form.getByLabel('Purchase name').inputValue(),'Fixture receipt');
 assert.equal(await form.getByLabel('Expense amount').inputValue(),'12.34');
 assert.equal(await page.getByText('Expense added.',{exact:true}).count(),0);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')).expenses.length),0);
});


test('blocked expense edit keeps the saved amount and can retry the retained draft',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:375,height:812}});
 await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
 await page.clock.setFixedTime(new Date('2026-12-13T08:00:00Z'));
 await page.addInitScript(()=>{
  const key='wanderwhiz.trip.v1';
  if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({currency:'AUD',currencyManual:true,
   expenses:[{id:'sample-expense',name:'Sample receipt',amount:1200,day:'2026-12-13',category:'Food',currency:'AUD'}]}));
  const set=Storage.prototype.setItem;
  Storage.prototype.setItem=function(k,v){
   if(window.fixtureExpenseWriteDenied&&k===key)throw new DOMException('Fixture quota exceeded','QuotaExceededError');
   return set.call(this,k,v);
  };
 });
 await page.goto(base+'/trip?spendingDate=2026-12-13#trip-spending');
 const ledger=page.getByRole('region',{name:'Monthly spending calendar'});
 await ledger.getByRole('button',{name:'Edit expense Sample receipt',exact:true}).click();
 const edit=ledger.getByRole('form',{name:'Edit expense'});
 await edit.getByLabel('Amount',{exact:true}).fill('99.50');
 await page.evaluate(()=>{window.fixtureExpenseWriteDenied=true;});
 await edit.getByRole('button',{name:'Save changes',exact:true}).click();
 await edit.getByRole('alert').getByText('Changes could not be saved. Your edits are still here.').waitFor();
 const stored=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')).expenses[0].amount);
 assert.equal(await stored(),1200);
 assert.equal(await edit.getByLabel('Amount',{exact:true}).inputValue(),'99.50');
 await page.evaluate(()=>{window.fixtureExpenseWriteDenied=false;});
 await edit.getByRole('button',{name:'Save changes',exact:true}).click();
 await ledger.getByRole('button',{name:'Edit expense Sample receipt',exact:true}).waitFor();
 assert.equal(await stored(),9950);
 await page.reload();
 assert.equal(await stored(),9950);
});
