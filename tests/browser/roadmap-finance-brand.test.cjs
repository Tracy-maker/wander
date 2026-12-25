const {revealReceiptDetails}=require('./receipt-details.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');
test('roadmap finance compares only explicitly linked amounts and preserves currencies in local CSV',async t=>{
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:390,height:820}});p.setDefaultTimeout(8000);
 await p.clock.setFixedTime(new Date('2028-05-08T12:00:00Z'));
 await p.addInitScript(()=>{
  if(sessionStorage.getItem('roadmap-finance'))return;sessionStorage.setItem('roadmap-finance','1');
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',currencyManual:true,expenses:[
   {id:'same',name:'Not linked',amount:4900,category:'Shopping',currency:'AUD',day:'2028-05-08'},
   {id:'else',name:'Different plan',amount:6500,category:'Food',currency:'AUD',day:'2028-05-08',itineraryId:'tokyo'},
   {id:'foreign',name:'=IMPORTDATA("x")',amount:1100,category:'Tickets',currency:'JPY',day:'2028-05-08',itineraryId:'osaka'},
  ]}));
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify(['osaka','tokyo'].map(id=>({id,destination:id==='osaka'?'Osaka':'Tokyo',name:id,currency:'AUD',budget:100,startDate:'2028-05-08',days:[{items:[]}]}))));
 });
 await p.goto(base+'/trip?plan=osaka&spendingDate=2028-05-08#trip-budget');
 const box=p.getByRole('region',{name:'Budget compared with linked expenses',exact:true});
 const tab=name=>p.getByRole('navigation',{name:'Daily Spending views'}).getByRole('link',{name,exact:true});
 await box.getByText('No linked spending in AUD yet.',{exact:true}).waitFor();
 await tab('Record Spending').click();
 const log=p.getByRole('form',{name:'Log an expense',exact:true});
 await revealReceiptDetails(log);await log.getByLabel('Expense itinerary',{exact:true}).selectOption('osaka');
 await log.getByLabel('Expense currency',{exact:true}).selectOption('AUD');
 await revealReceiptDetails(log);await log.getByLabel('Purchase name',{exact:true}).fill('Lunch');
 await log.getByLabel('Expense amount',{exact:true}).fill('25');
 await log.getByRole('button',{name:'Add expense',exact:true}).click();
 await tab('Trip Budgets').click();
 await box.getByText(/Remaining against linked spending/).waitFor();
 assert.match(await box.innerText(),/25\.00/);
 assert.match(await box.innerText(),/75\.00/);
 assert.match(await box.innerText(),/JPY/);
 assert.doesNotMatch(await box.innerText(),/49\.00|65\.00/);
 await box.getByText('Spending breakdown · AUD',{exact:true}).click();
 await box.getByRole('region',{name:'By category',exact:true}).getByText('Food',{exact:true}).waitFor();
 const download=p.waitForEvent('download');
 await box.getByRole('button',{name:'Download linked expenses CSV',exact:true}).click();
 const text=await readFile(await (await download).path(),'utf8');
 assert.match(text,/"Lunch","Food","25\.00","AUD"/);
 assert.match(text,/"'=IMPORTDATA/);assert.match(text,/"1100","JPY"/);
 assert.doesNotMatch(text,/Not linked|Different plan/);
 await tab('Record Spending').click();
 const calendar=p.getByRole('region',{name:'Monthly spending calendar',exact:true});
 await calendar.getByRole('button',{name:'Edit expense Lunch',exact:true}).click();
 const editor=calendar.getByRole('form',{name:'Edit expense',exact:true});
 await editor.getByLabel('Linked itinerary',{exact:true}).selectOption('');
 await editor.getByRole('button',{name:'Save changes',exact:true}).click();
 await calendar.getByRole('button',{name:'Edit expense Lunch',exact:true}).waitFor();
 await tab('Trip Budgets').click();
 await box.getByText('No linked spending in AUD yet.',{exact:true}).waitFor();
});
test('public pages use product metadata and an actual share image rather than the CRA template',async t=>{
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());
 const p=await browser.newPage();
 await p.goto(base+'/attractions');
 await p.waitForFunction(()=>document.title==='Explore nearby places | WanderWhiz');
 assert.equal(await p.title(),'Explore nearby places | WanderWhiz');
 assert.match(await p.locator('meta[name="description"]').getAttribute('content'),/places to eat/);
 const tag=await p.locator('meta[property="og:image"]').getAttribute('content');
 assert.match(tag,/\/share-card\.png$/);
 const response=await p.request.get(base+'/share-card.png');
 assert.equal(response.ok(),true);
 const png=await response.body();
 assert.equal(png.readUInt32BE(16),1200);assert.equal(png.readUInt32BE(20),630);
});
