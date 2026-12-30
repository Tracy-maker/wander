const {revealReceiptDetails}=require('./receipt-details.cjs');
const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {readFile}=require('node:fs/promises');
const subview=(page,name)=>page.getByRole('navigation',{name:'Daily Spending views'}).getByRole('link',{name,exact:true});
const record=page=>subview(page,'Record Spending').click();
const analysis=page=>subview(page,'Insights').click();
const showReports=page=>subview(page,'Reports').click();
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
 const summary=page.getByRole('region',{name:'Spending totals'});
 assert.match(await summary.innerText(),/Remaining Budget[\s\S]*Not set/);
 assert.equal(await subview(page,'Record Spending').getAttribute('aria-current'),'page');
 const daily=page.getByRole('region',{name:'Daily log'}),form=daily.getByRole('form',{name:'Log an expense'}),trip=form.getByLabel('Expense itinerary');
 const date=daily.getByLabel('Log date'),currency=form.getByLabel('Expense currency');
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')).expenses);
 async function input(name,code,amount){
  await currency.selectOption(code);await revealReceiptDetails(form);await form.getByLabel('Purchase name').fill(name);await form.getByLabel('Expense amount').fill(amount);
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
 await revealReceiptDetails(form);await trip.selectOption('osaka');await add.click();
 assert.equal((await read()).at(-1).itineraryId,'osaka');
 assert.equal((await read()).at(-1).currency,'CNY');
 assert.equal(await trip.inputValue(),'@choose');

 await date.fill('2026-12-16');assert.equal(await trip.inputValue(),'dalian');
 await revealReceiptDetails(form);await trip.selectOption('');await input('Personal coffee','CNY','22');await add.click();
 assert.equal((await read()).at(-1).itineraryId,undefined);
 await date.fill('2026-12-03');assert.equal(await trip.inputValue(),'');
 await input('Regular coffee','AUD','12');await add.click();
 assert.equal((await read()).at(-1).itineraryId,undefined);
 assert.deepEqual((await read())[0],old);
 const limit=daily.getByRole('region',{name:'Spending limit'});
 assert.equal(await limit.getByRole('textbox',{name:'Spending limit',exact:true}).count(),0);
 await limit.getByRole('button',{name:'Set limit',exact:true}).click();
 await limit.getByRole('textbox',{name:'Spending limit',exact:true}).fill('100');
 await limit.getByRole('button',{name:'Save',exact:true}).click();
 await limit.getByRole('status').filter({hasText:'Limit saved.'}).waitFor();
 assert.equal(await limit.getByRole('textbox',{name:'Spending limit',exact:true}).count(),0);

 const reports=page.getByRole('region',{name:'Spending reports'});
 await showReports(page);
 const period=reports.getByLabel('Report period'),totals=reports.locator('dl');await period.selectOption('week');
 await reports.getByLabel('Report date').fill('2026-12-15');
 assert.match(await totals.innerText(),/CNY[\s\S]*42\.00/);
 assert.match(await totals.innerText(),/JPY[\s\S]*910/);
 assert.doesNotMatch(await totals.innerText(),/AUD/);
 await period.selectOption('month');
 assert.match(await totals.innerText(),/AUD[\s\S]*12\.00/);
 assert.doesNotMatch(await totals.innerText(),/24\.50/);
 await reports.getByLabel('Report category').selectOption('Transport');
 await reports.getByText('No recorded payments for this report.').waitFor();
 await reports.getByLabel('Report category').selectOption('Food');
 await reports.getByLabel('Report currency').selectOption('JPY');
 assert.match(await totals.innerText(),/JPY[\s\S]*910/);
 assert.doesNotMatch(await totals.innerText(),/AUD|CNY/);
 await period.selectOption('trip');
 await reports.getByLabel('Trip for report').selectOption('dalian');
 assert.match(await totals.innerText(),/JPY[\s\S]*910/);
 assert.doesNotMatch(await totals.innerText(),/CNY|AUD/);
 const [download]=await Promise.all([page.waitForEvent('download'),reports.getByRole('button',{name:'Download report CSV'}).click()]);
 assert.match(download.suggestedFilename(),/trip-spending\.csv$/);
 const csv=await readFile(await download.path(),'utf8');
 assert.match(csv,/"Dalian receipt in yen","Food","JPY","910"/);
 assert.doesNotMatch(csv,/Personal coffee|Existing everyday entry|CNY/);
 assert.equal(await daily.isVisible(),false);
 assert.equal(await summary.isVisible(),true);
 assert.equal(await subview(page,'Reports').getAttribute('aria-current'),'page');
 assert.equal(await page.getByRole('navigation',{name:'My Trip sections'}).getByRole('link').count(),4);
 await page.goBack();
 await form.waitFor();
 await page.goForward();
 await reports.waitFor();
 assert.equal(await reports.getByLabel('Report currency').inputValue(),'JPY');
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
 const top=page.getByRole('group',{name:'Recorded totals in original currencies'});
 const chart=insights.getByRole('region',{name:'Monthly recorded spending'});
 const report=page.getByRole('region',{name:'Spending reports'});
 const totals=report.locator('dl');
 const calendar=page.getByRole('region',{name:'Monthly spending calendar'}),details=calendar.locator('.ww-calendar-detail');
 async function shown(value){
  await top.getByText(new RegExp(value)).first().waitFor();
  await details.getByText(new RegExp(value)).first().waitFor();
  await analysis(page);
  await chart.getByText(new RegExp(value)).first().waitFor();
  assert.equal(await report.isVisible(),false);
  await showReports(page);
  await totals.getByText(new RegExp(value)).first().waitFor();
  assert.equal(await insights.isVisible(),false);
  assert.equal(await page.evaluate(()=>window.__navigationStart),start);
  assert.equal(await details.isVisible(),false);
  await record(page);
 }
 await shown('20\\.00');
 const form=page.getByRole('form',{name:'Log an expense'});
 await revealReceiptDetails(form);await form.getByLabel('Purchase name').fill('Lunch');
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
 await revealReceiptDetails(log);await receiptTrip.selectOption('osaka');
 await revealReceiptDetails(log);await log.getByLabel('Purchase name').fill('Train receipt');
 await log.getByLabel('Expense amount').fill('180');
 const reports=page.getByRole('region',{name:'Spending reports'});
 await showReports(page);
 await reports.getByLabel('Report period').selectOption('trip');
 await reports.getByLabel('Trip for report').selectOption('osaka');
 await reports.getByText('No recorded payments for this report.').waitFor();
 await record(page);
 assert.equal(await log.getByLabel('Purchase name').inputValue(),'Train receipt');
 await log.getByRole('button',{name:'Add expense',exact:true}).click();
 await showReports(page);
 await reports.locator('dl').getByText(/180/).waitFor();
 await record(page);
 const details=page.getByRole('region',{name:'Monthly spending calendar'}).locator('.ww-calendar-detail');
 await details.getByRole('button',{name:'Edit expense Train receipt'}).click();
 const edit=details.getByRole('form',{name:'Edit expense'});
 await edit.getByLabel('Linked itinerary').selectOption('tokyo');
 await edit.getByRole('button',{name:'Save changes',exact:true}).click();
 await showReports(page);
 await reports.getByText('No recorded payments for this report.').waitFor();
 await reports.getByLabel('Trip for report').selectOption('tokyo');
 await reports.locator('dl').getByText(/180/).waitFor();
 await reports.getByLabel('Report period').selectOption('week');
 await reports.locator('dl').getByText(/180/).waitFor();
 assert.equal((await page.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')).expenses)).length,1);
 assert.equal(await page.evaluate(()=>performance.timeOrigin),start);
});

for(const width of [320,1440])test('spending limit only warns above the saved amount at '+width,async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
 const page=await b.newPage({viewport:{width,height:900},hasTouch:width<600});
 await page.clock.setFixedTime(new Date('2026-12-20T12:00:00Z'));
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await page.addInitScript(()=>{
  if(sessionStorage.getItem('limit-test-seeded'))return;
  sessionStorage.setItem('limit-test-seeded','yes');
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',currencyManual:true,expenses:[
   {id:'baseline',name:'Breakfast',day:'2026-12-20',amount:1000,currency:'AUD',category:'Food'},
   {id:'other',name:'Yen receipt',day:'2026-12-20',amount:2000,currency:'JPY',category:'Food'}
  ]}));
 });
 await page.goto(base+'/trip#trip-spending');
 const limit=page.getByRole('region',{name:'Spending limit'});
 const summary=page.getByRole('region',{name:'Spending totals'});
 const bar=limit.getByRole('progressbar',{name:'Spending limit used'});
 const warning=limit.getByRole('status').filter({hasText:'Over limit by'});
 const color=()=>bar.evaluate(el=>getComputedStyle(el).accentColor);
 const field=limit.getByRole('textbox',{name:'Spending limit'});
 const open=label=>limit.getByRole('button',{name:label,exact:true}).click();
 const save=async amount=>{await field.fill(amount);await open('Save');await field.waitFor({state:'hidden'});};
 await limit.getByText('No limit set',{exact:true}).waitFor();
 assert.equal(await bar.count(),0);
 await open('Set limit');
 await save('10');
 assert.equal(await warning.count(),0,'exactly at limit is not over');
 const neutral=await color();
 await open('Edit');
 await save('9');
 await warning.waitFor();
 assert.match(await warning.innerText(),/Over limit by .*1\.00/);
 assert.equal(await color(),'rgb(157, 48, 40)');
 assert.notEqual(await color(),neutral);
 await summary.getByText('Over spending limit',{exact:true}).waitFor();
 const edit=limit.getByRole('button',{name:'Edit',exact:true});
 const editSize=await edit.evaluate(el=>({font:parseFloat(getComputedStyle(el).fontSize),height:el.getBoundingClientRect().height}));
 assert.ok(editSize.font<=14&&editSize.height>=44);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 if(process.env.SPENDING_LIMIT_SCREENSHOTS)await limit.screenshot({path:process.env.SPENDING_LIMIT_SCREENSHOTS+'/limit-'+width+'.png'});
 await page.reload();
 await warning.waitFor();
 await limit.getByLabel('Budget currency').selectOption('JPY');
 await limit.getByText('No limit set',{exact:true}).waitFor();
 assert.equal(await bar.count(),0);
 await limit.getByLabel('Budget currency').selectOption('AUD');
 await warning.waitFor();
 await open('Edit');
 await save('12');
 assert.equal(await warning.count(),0);
 assert.equal(await color(),neutral);
 assert.equal(await summary.getByText('Over spending limit',{exact:true}).count(),0);
});

for(const width of [320,1440])test('finance views are distinct and share My Plan tabs at '+width,async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
 const page=await b.newPage({viewport:{width,height:920},hasTouch:width<600});
 await page.clock.setFixedTime(new Date('2026-12-20T12:00:00Z'));
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await page.addInitScript(({plans,expenses})=>{
  if(sessionStorage.getItem('views-ready'))return;
  sessionStorage.setItem('views-ready','1');
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify(plans));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',currencyManual:true,expenses}));
 },{plans:[{...plan('mel','2026-12-16',3,'Melbourne, Australia','AUD'),budget:1500}],expenses:[
  {...old,day:'2026-12-16',amount:333252400,itineraryId:'mel'},
  {...old,id:'tickets',day:'2026-12-17',amount:8500,category:'Tickets',itineraryId:'mel'},
  {...old,id:'oct',day:'2026-10-29',amount:120000},
 ]});
 await page.goto(base+'/trip#trip-spending');
 const names=['Record Spending','Insights','Reports','Trip Budgets'];
 const panels=['Daily log','Spending insights','Spending reports','Trip budgets'];
 const label=page.getByRole('navigation',{name:'Daily Spending views'});
 await label.waitFor();
 assert.deepEqual(await label.getByRole('link').allTextContents(),names);
 const style=link=>link.evaluate(el=>{
  const s=getComputedStyle(el);
  return {font:s.fontSize,weight:s.fontWeight,bg:s.backgroundColor,underline:s.borderBottomColor,height:s.minBlockSize};
 });
 for(let index=0;index<names.length;index++){
  await subview(page,names[index]).click();
  assert.equal(await subview(page,names[index]).getAttribute('aria-current'),'page');
  for(let j=0;j<panels.length;j++)assert.equal(await page.getByRole('region',{name:panels[j],exact:true}).isVisible(),j===index);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  if(index>0&&process.env.SPENDING_VIEWS_SCREENSHOTS)await page.screenshot({path:process.env.SPENDING_VIEWS_SCREENSHOTS+'/'+index+'-'+width+'.png'});
 }
 const spendingStyle=await style(subview(page,'Trip Budgets'));
 await page.goto(base+'/trip?plan=mel#trip-budget');
 assert.equal(await subview(page,'Trip Budgets').getAttribute('aria-current'),'page');
 assert.equal(await page.getByLabel('Trip for budget').inputValue(),'mel');
 await page.goto(base+'/trip/pip/mel?view=plan&page=settings');
 const myPlan=page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'← Back to itinerary',exact:true});
 await myPlan.waitFor();
 assert.ok((await myPlan.boundingBox()).height>=44,'return to itinerary remains a full-size navigation control');
 if(process.env.SPENDING_VIEWS_SCREENSHOTS)await page.screenshot({path:process.env.SPENDING_VIEWS_SCREENSHOTS+'/plan-'+width+'.png'});
});

for(const width of [320,1440])test('optional comparison across months preserves exact original amounts and filtered shares at '+width,async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
 const page=await b.newPage({viewport:{width,height:920},hasTouch:width<600});
 await page.clock.setFixedTime(new Date('2026-12-20T12:00:00Z'));
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await page.addInitScript(expenses=>{
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',currencyManual:true,expenses}));
 },[
  {...old,id:'jul',day:'2026-07-04',amount:10000},
  {...old,id:'aug',day:'2026-08-05',amount:30000},
  {...old,id:'oct',day:'2026-10-06',amount:10000,category:'Tickets'},
  {...old,id:'dec',day:'2026-12-07',amount:50000},
  {...old,id:'yen',day:'2026-12-08',amount:3324524,currency:'JPY'},
 ]);
 await page.goto(base+'/trip?spendingView=insights#trip-spending');
 const graph=page.getByRole('region',{name:'Spending across months'});
 assert.equal(await graph.isVisible(),false);
 await page.getByText('Compare months',{exact:true}).click();
 const list=graph.getByRole('list',{name:'Monthly amounts and shares'});
 const month=code=>list.locator('li').filter({has:page.locator('time[datetime="'+code+'"]')});
 assert.equal(await list.getByRole('listitem').count(),6);
 await month('2026-08').getByText(/300\.00/).waitFor();
 await month('2026-08').getByText('30%',{exact:true}).waitFor();
 await month('2026-09').getByText('None logged',{exact:true}).waitFor();
 await month('2026-09').getByText('0%',{exact:true}).waitFor();
 await month('2026-12').getByText('50%',{exact:true}).waitFor();
 const pie=graph.locator('.ww-month-pie');
 const fill=await pie.evaluate(el=>el.style.backgroundImage);
 assert.deepEqual(Array.from(fill.matchAll(/([0-9.]+)turn/g),m=>Number(m[1])),[0,.1,.1,.4,.4,.5,.5,1]);
 const box=await pie.boundingBox();
 assert.ok(Math.abs(box.width-box.height)<1,'pie must be circular');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 if(process.env.MONTH_PIE_SCREENSHOTS)await graph.screenshot({path:process.env.MONTH_PIE_SCREENSHOTS+'/pie-'+width+'.png'});
 await page.getByLabel('Trend category').selectOption('Tickets');
 await month('2026-10').getByText('100%',{exact:true}).waitFor();
 await month('2026-12').getByText('0%',{exact:true}).waitFor();
 await page.getByLabel('Trend category').selectOption('Transport');
 await graph.getByText('No spending for this selection.').waitFor();
 assert.equal(await list.count(),0);
 await page.getByLabel('Trend category').selectOption('');
 await page.getByLabel('Insight currency').selectOption('JPY');
 await month('2026-12').getByText(/3,324,524/).waitFor();
 await month('2026-12').getByText('100%',{exact:true}).waitFor();
 assert.equal(await list.getByRole('listitem').count(),1);
 const single=await pie.evaluate(el=>el.style.backgroundImage);
 assert.deepEqual(Array.from(single.matchAll(/([0-9.]+)turn/g),m=>Number(m[1])),[0,1]);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 if(process.env.MONTH_PIE_SCREENSHOTS)await graph.screenshot({path:process.env.MONTH_PIE_SCREENSHOTS+'/pie-single-'+width+'.png'});
});

for(const width of [320,1440])test('selected month charts category shares and links slices to the spending table at '+width,async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
 const page=await b.newPage({viewport:{width,height:900},isMobile:width===320,hasTouch:width===320});
 await page.clock.setFixedTime(new Date('2026-12-19T12:00:00Z'));
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await page.addInitScript(expenses=>{
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',currencyManual:true,expenses}));
 },[
  {...old,id:'fees',day:'2026-12-05',amount:326464600,category:'Travel fees'},
  {...old,id:'stay',day:'2026-12-06',amount:6464600,category:'Accommodation'},
  {...old,id:'fuel',day:'2026-12-08',amount:323200,category:'Fuel'},
  {...old,id:'extra-small',day:'2026-12-08',amount:1,category:'Other'},
  {...old,id:'older',day:'2026-11-30',amount:995000,category:'Travel fees'},
  {...old,id:'yen',day:'2026-12-08',amount:122888,category:'Food',currency:'JPY'},
 ]);
 await page.goto(base+'/trip?spendingView=insights#trip-spending');
 const graph=page.getByRole('region',{name:'Monthly recorded spending'});
 const slice=graph.locator('.ww-category-pie');
 const table=page.getByRole('table',{name:/Spending by category/}),row=name=>table.getByRole('row').filter({has:page.getByRole('rowheader',{name,exact:true})});
 const category=name=>row(name).getByRole('button',{name,exact:true});
 await slice.getByText('98%',{exact:true}).waitFor();
 assert.equal(await slice.getByText('100%',{exact:true}).count(),0);
 assert.equal(await graph.getByRole('list').count(),0,'do not repeat category rows under the chart');
 assert.equal(await page.getByRole('region',{name:/^Spending by category/}).getByText('Scroll to see more',{exact:false}).count(),0,'short category list needs no hint');
 await row('Accommodation').getByText('2%',{exact:true}).waitFor();
 await row('Fuel').getByText('<1%',{exact:true}).waitFor();
 assert.equal(await slice.locator('path').count(),4);
 await slice.scrollIntoViewIfNeeded();
 const box=await slice.boundingBox(),x=box.x+box.width*.5,y=box.y+box.height*.76;
 if(width===320)await page.touchscreen.tap(x,y);
 else{
  await page.mouse.move(x,y);
  assert.equal(await row('Travel fees').getAttribute('data-active'),'true');
  await graph.locator('.ww-category-share-detail').getByText(/3,264,646\.00/).waitFor();
  await page.mouse.click(x,y);
  await page.mouse.move(4,4);
 }
 assert.equal(await category('Travel fees').getAttribute('aria-pressed'),'true');
 assert.equal(await row('Travel fees').getAttribute('data-active'),'true');
 if(width===320)await category('Fuel').tap();
 else{
  await category('Fuel').focus();
  await category('Fuel').press('Enter');
 }
 assert.equal(await row('Fuel').getAttribute('data-active'),'true');
 assert.equal(await row('Travel fees').getAttribute('data-active'),'false');
 await graph.locator('.ww-category-share-detail').getByText(/3,232\.00/).waitFor();
 await page.getByLabel('Month',{exact:true}).selectOption('2026-11');
 await graph.getByText(/9,950\.00 total/).waitFor();
 assert.equal(await row('Travel fees').getAttribute('data-active'),'false');
 await page.getByLabel('Insight currency').selectOption('JPY');
 await graph.getByText(/122,888 total/).waitFor();
 await row('Food').getByText('100%',{exact:true}).waitFor();
 assert.equal(await category('Fuel').count(),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
});

for(const width of [320,1440])test('overflow scrolls only the categories while keeping headings, totals and slice links at '+width,async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
 const page=await b.newPage({viewport:{width,height:900},isMobile:width===320,hasTouch:width===320});
 await page.clock.setFixedTime(new Date('2026-12-19T12:00:00Z'));
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await page.addInitScript(expenses=>{
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',currencyManual:true,expenses}));
 },['Food','Groceries','Tickets','Transport','Fuel','Accommodation','Shopping','Travel fees','Other']
 .map((category,i)=>({...old,category,id:'row-'+i,day:'2026-12-12',amount:1000-i*100})));
 await page.goto(base+'/trip?spendingView=insights#trip-spending');
 const panel=page.getByRole('region',{name:'Spending category list',exact:true});
 const table=panel.getByRole('table'),chart=page.getByRole('region',{name:'Monthly recorded spending'});
 const footer=table.getByRole('rowheader',{name:'Total',exact:true}),head=table.getByRole('columnheader',{name:'Category',exact:true});
 await page.getByRole('region',{name:/^Spending by category/}).getByText('Scroll to see more',{exact:false}).waitFor();
 assert.equal(await panel.getAttribute('tabindex'),'0');
 const before=await panel.evaluate(el=>({max:el.clientHeight,full:el.scrollHeight}));
 assert.ok(before.full>before.max+50);
 assert.equal(await table.getByRole('row').count(),11);
 await panel.focus();
 const prev=await page.evaluate(()=>scrollY);
 await page.keyboard.press('End');
 await page.waitForFunction(()=>{
  const list=document.querySelector('[aria-label="Spending category list"]');
  return list.scrollHeight-list.clientHeight-list.scrollTop<=1;
 });
 assert.equal(await page.evaluate(()=>scrollY),prev,'End scrolls the category panel, not the page');
 const hiddenBefore=await table.getByRole('button',{name:'Other',exact:true}).evaluate(el=>el.getBoundingClientRect().top);
 await table.getByRole('button',{name:'Other',exact:true}).press('Enter');
 assert.equal(await table.getByRole('button',{name:'Other',exact:true}).getAttribute('aria-pressed'),'true');
 await chart.locator('.ww-category-share-detail').getByText(/2\.00/).waitFor();
 const box=await panel.boundingBox(),h=await head.boundingBox(),f=await footer.boundingBox();
 assert.ok(h.y>=box.y-1&&f.y+f.height<=box.y+box.height+1,'header and total stay within the panel at the scroll end');
 assert.ok(hiddenBefore>=h.y+h.height-1&&hiddenBefore<f.y,'last category appears above the sticky total');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
});
