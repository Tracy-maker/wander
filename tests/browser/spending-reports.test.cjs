const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname));
const plan=(id,startDate,days,destination,currency)=>({id,startDate,destination,name:destination.split(',')[0]+' trip',budget:0,currency,source:'manual',days:Array.from({length:days},()=>({items:[]}))});
const old={id:'old',name:'Existing everyday entry',day:'2026-11-30',amount:1250,currency:'AUD',category:'Food'};
for(const width of [390,1280])test('expense attribution, compact save actions and independent original-currency reports at '+width,async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
 const page=await b.newPage({viewport:{width,height:900},hasTouch:width<600});page.setDefaultTimeout(7500);
 await page.clock.setFixedTime(new Date('2026-12-20T12:00:00Z'));
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await page.addInitScript(({plans,old})=>{
  if(sessionStorage.getItem('expense-report-test-seeded'))return;sessionStorage.setItem('expense-report-test-seeded','yes');
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify(plans));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',currencyManual:true,expenses:[old]}));
 },{plans:[plan('osaka','2026-12-13',2,'Osaka, Japan','JPY'),plan('dalian','2026-12-14',4,'Dalian, China','CNY')],old});
 await page.goto(base+'/trip#trip-spending');
 const daily=page.getByRole('region',{name:'Daily log'}),form=daily.getByRole('form',{name:'Log an expense'}),trip=form.getByLabel('Expense itinerary');
 const date=daily.getByLabel('Log date'),currency=form.getByLabel('Expense currency');
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')).expenses);
 async function input(name,code,amount){
  await currency.selectOption(code);await form.getByLabel('Purchase name').fill(name);await form.getByLabel('Expense amount').fill(amount);
 }
 const add=form.getByRole('button',{name:'Add expense'});
 await date.fill('2026-12-15');
 assert.equal(await trip.inputValue(),'dalian');
 await input('Dalian receipt in yen','JPY','910');
 await add.click();
 await form.getByRole('status').filter({hasText:'Expense added.'}).waitFor();
 assert.equal((await read()).at(-1).itineraryId,'dalian');
 assert.equal((await read()).at(-1).currency,'JPY');

 await date.fill('2026-12-14');assert.equal(await trip.inputValue(),'@choose');
 await input('Osaka receipt in yuan','CNY','20');
 assert.equal(await trip.inputValue(),'@choose');
 await add.click();
 await form.getByRole('alert').filter({hasText:'Choose a trip or everyday spending.'}).waitFor();
 assert.equal((await read()).length,2);
 await trip.selectOption('osaka');await add.click();
 assert.equal((await read()).at(-1).itineraryId,'osaka');
 assert.equal((await read()).at(-1).currency,'CNY');
 assert.equal(await trip.inputValue(),'@choose');

 await date.fill('2026-12-16');assert.equal(await trip.inputValue(),'dalian');
 await trip.selectOption('');await input('Personal coffee','CNY','22');await add.click();
 assert.equal((await read()).at(-1).itineraryId,undefined);
 await date.fill('2026-12-03');assert.equal(await trip.inputValue(),'');
 await input('Regular coffee','AUD','12');await add.click();
 assert.equal((await read()).at(-1).itineraryId,undefined);
 assert.deepEqual((await read())[0],old);
 const limit=daily.getByRole('region',{name:'Spending limit'});
 assert.equal(await limit.getByRole('textbox',{name:'Spending limit',exact:true}).count(),0);
 await limit.getByRole('button',{name:'Set spending limit',exact:true}).click();
 await limit.getByRole('textbox',{name:'Spending limit',exact:true}).fill('100');
 await limit.getByRole('button',{name:'Save spending limit',exact:true}).click();
 await limit.getByRole('status').filter({hasText:'Limit saved.'}).waitFor();
 assert.equal(await limit.getByRole('textbox',{name:'Spending limit',exact:true}).count(),0);

 const reports=page.getByRole('region',{name:'Spending reports'});
 await reports.locator('summary').click();
 const period=reports.getByLabel('Report period'),totals=reports.locator('dl');await period.selectOption('week');
 await reports.getByLabel('Report date').fill('2026-12-15');
 assert.match(await totals.innerText(),/CNY[\s\S]*42\.00/);
 assert.match(await totals.innerText(),/JPY[\s\S]*910/);
 assert.doesNotMatch(await totals.innerText(),/AUD/);
 await period.selectOption('month');
 assert.match(await totals.innerText(),/AUD[\s\S]*12\.00/);
 assert.doesNotMatch(await totals.innerText(),/24\.50/);
 await period.selectOption('trip');
 await reports.getByLabel('Trip for report').selectOption('dalian');
 assert.match(await totals.innerText(),/JPY[\s\S]*910/);
 assert.doesNotMatch(await totals.innerText(),/CNY|AUD/);
 const [download]=await Promise.all([page.waitForEvent('download'),reports.getByRole('button',{name:'Download report CSV'}).click()]);
 assert.match(download.suggestedFilename(),/trip-spending\.csv$/);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
});

for(const width of [390,1280])test('backdate a receipt to the 13th; missing currency and amount are visible and the calendar card fills the row at '+width,async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
 const page=await b.newPage({viewport:{width,height:900},hasTouch:width<600});
 page.setDefaultTimeout(7500);
 await page.clock.setFixedTime(new Date('2026-12-14T07:00:00Z'));
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await page.goto(base+'/trip#trip-spending');
 const log=page.getByRole('form',{name:'Log an expense'});
 const currency=log.getByLabel('Expense currency');
 const amount=log.getByLabel('Expense amount');
 const submit=log.getByRole('button',{name:'Add expense'});
 const calendar=page.getByRole('region',{name:'Monthly spending calendar'});
 await calendar.getByRole('button',{name:'Spending on 2026-12-13'}).click();
 assert.equal(await page.getByLabel('Log date').inputValue(),'2026-12-13');
 await page.getByLabel('Budget currency').selectOption('AUD');
 assert.equal(await currency.inputValue(),'','changing the limit currency does not choose the receipt currency');
 assert.equal(await log.getByLabel('Budget currency').count(),0);
 await submit.click();
 await log.getByRole('alert').filter({hasText:'Choose the currency on your receipt.'}).waitFor();
 await log.getByRole('alert').filter({hasText:'Enter the amount you paid.'}).waitFor();
 assert.equal(await currency.getAttribute('aria-invalid'),'true');
 assert.equal(await amount.getAttribute('aria-invalid'),'true');
 assert.equal(await currency.evaluate(el=>el===document.activeElement),true);
 await amount.fill('55.50');
 await currency.selectOption('CNY');
 assert.equal(await amount.inputValue(),'55.50');
 await submit.click();
 await log.getByText('Expense added.',{exact:true}).waitFor();
 await calendar.getByRole('button',{name:'Edit expense Meal',exact:true}).waitFor();
 const [receipt]=await page.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')).expenses);
 assert.deepEqual({day:receipt.day,amount:receipt.amount,currency:receipt.currency,trip:receipt.itineraryId},
 {day:'2026-12-13',amount:5550,currency:'CNY',trip:undefined});
 const [grid,card]=await Promise.all([calendar.locator('.ww-calendar-grid').boundingBox(),calendar.locator('.ww-calendar-detail').boundingBox()]);
 assert.ok(Math.abs(grid.x-card.x)<1&&Math.abs(grid.width-card.width)<1);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

test('monthly total, open breakdown, report and selected calendar day update together without refresh',async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
 const page=await b.newPage({viewport:{width:1280,height:900}});page.setDefaultTimeout(7500);
 await page.clock.setFixedTime(new Date('2026-12-14T07:00:00Z'));
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await page.addInitScript(()=>{
  window.__navigationStart=performance.timeOrigin;
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'CNY',currencyManual:true,expenses:[
   {id:'existing',day:'2026-12-13',currency:'CNY',category:'Food',name:'Breakfast',amount:2000}
  ]}));
 });
 await page.goto(base+'/trip?spendingDate=2026-12-13#trip-spending');
 const start=await page.evaluate(()=>window.__navigationStart);
 const insights=page.getByRole('region',{name:'Spending insights'});
 const top=insights.getByRole('group',{name:'Recorded totals in original currencies'});
 await insights.getByText('View spending breakdown',{exact:true}).click();
 const chart=insights.getByRole('region',{name:'Monthly recorded spending'});
 const report=page.getByRole('region',{name:'Spending reports'});
 await report.locator('summary').click();
 const totals=report.locator('dl');
 const calendar=page.getByRole('region',{name:'Monthly spending calendar'}),details=calendar.locator('.ww-calendar-detail');
 async function shown(value){
  for(const view of [top,chart,totals,details])await view.getByText(new RegExp(value)).first().waitFor();
  assert.equal(await page.evaluate(()=>window.__navigationStart),start);
  assert.equal(await insights.locator('details').evaluate(el=>el.open),true);
  assert.equal(await report.locator('details').evaluate(el=>el.open),true);
 }
 await shown('20\\.00');
 const form=page.getByRole('form',{name:'Log an expense'});
 await form.getByLabel('Purchase name').fill('Lunch');
 await form.getByLabel('Expense amount').fill('10.25');
 await form.getByRole('button',{name:'Add expense'}).click();
 await shown('30\\.25');
 await details.getByRole('button',{name:'Edit expense Lunch',exact:true}).click();
 const editor=details.getByRole('form',{name:'Edit expense'});
 await editor.getByLabel('Amount',{exact:true}).fill('5.50');
 await editor.getByRole('button',{name:'Save changes'}).click();
 await shown('25\\.50');
 await details.getByRole('button',{name:/Lunch/}).filter({hasNotText:'Edit'}).click();
 page.once('dialog',d=>d.accept());
 await details.getByRole('button',{name:'Delete expense Lunch',exact:true}).click();
 await shown('20\\.00');
});

test('same-currency overlapping trips require a choice and moving a receipt updates open reports',async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
 const page=await b.newPage({viewport:{width:1280,height:900}});page.setDefaultTimeout(8000);
 await page.clock.setFixedTime(new Date('2026-12-14T07:00:00Z'));
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await page.addInitScript(({rows})=>{
  if(sessionStorage.getItem('scoped-report-seeded'))return;
  sessionStorage.setItem('scoped-report-seeded','yes');
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify(rows));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'JPY',currencyManual:true,expenses:[]}));
 },{rows:[plan('osaka','2026-12-13',2,'Osaka, Japan','JPY'),plan('tokyo','2026-12-14',3,'Tokyo, Japan','JPY')]});
 await page.goto(base+'/trip?spendingDate=2026-12-14#trip-spending');
 const start=await page.evaluate(()=>performance.timeOrigin);
 const log=page.getByRole('form',{name:'Log an expense'});
 const receiptTrip=log.getByLabel('Expense itinerary');
 assert.equal(await receiptTrip.inputValue(),'@choose');
 await log.getByLabel('Expense currency').selectOption('JPY');
 assert.equal(await receiptTrip.inputValue(),'@choose');
 await receiptTrip.selectOption('osaka');
 await log.getByLabel('Purchase name').fill('Train receipt');
 await log.getByLabel('Expense amount').fill('180');
 const reports=page.getByRole('region',{name:'Spending reports'});
 await reports.locator('summary').click();
 await reports.getByLabel('Report period').selectOption('trip');
 await reports.getByLabel('Trip for report').selectOption('osaka');
 await reports.getByText('No recorded payments for this report.').waitFor();
 await log.getByRole('button',{name:'Add expense',exact:true}).click();
 await reports.locator('dl').getByText(/180/).waitFor();
 const details=page.getByRole('region',{name:'Monthly spending calendar'}).locator('.ww-calendar-detail');
 await details.getByRole('button',{name:'Edit expense Train receipt'}).click();
 const edit=details.getByRole('form',{name:'Edit expense'});
 await edit.getByLabel('Linked itinerary').selectOption('tokyo');
 await edit.getByRole('button',{name:'Save changes',exact:true}).click();
 await reports.getByText('No recorded payments for this report.').waitFor();
 await reports.getByLabel('Trip for report').selectOption('tokyo');
 await reports.locator('dl').getByText(/180/).waitFor();
 await reports.getByLabel('Report period').selectOption('week');
 await reports.locator('dl').getByText(/180/).waitFor();
 assert.equal((await page.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')).expenses)).length,1);
 assert.equal(await page.evaluate(()=>performance.timeOrigin),start);
});
