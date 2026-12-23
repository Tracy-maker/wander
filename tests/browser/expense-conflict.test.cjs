const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));

test('Daily Spending preserves another tab’s newer payment and retains a stale editor until cancelled',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:900}});
 const page=await context.newPage(),other=await context.newPage();
 const day='2026-12-22',key='wanderwhiz.trip.v1';
 const expense={id:'conflict',name:'Lunch',day,amount:1200,currency:'AUD',category:'Food'};
 for(const p of [page,other]){
  await p.clock.setFixedTime(new Date('2026-12-22T12:00:00Z'));
  await p.route('**/*',r=>new URL(r.request().url()).origin===base.origin?r.continue():r.abort());
 }
 await page.goto(base.origin+'/trip#trip-spending');
 await page.evaluate(({key,expense})=>{
  localStorage.setItem(key,JSON.stringify({currency:'AUD',currencyManual:true,expenses:[expense]}));
  window.dispatchEvent(new Event('wander-workspace-applied'));
 },{key,expense});
 await other.goto(base.origin+'/trip#trip-spending');
 const calendar=page.getByRole('region',{name:'Monthly spending calendar'});
 await calendar.getByRole('button',{name:'Spending on '+day}).click();
 await calendar.getByRole('button',{name:'Edit expense Lunch',exact:true}).click();
 const form=calendar.getByRole('form',{name:'Edit expense'});
 await form.getByLabel('Amount',{exact:true}).fill('5');
 await other.evaluate(({key})=>{
  const value=JSON.parse(localStorage.getItem(key));
  value.expenses[0].amount=2500;
  localStorage.setItem(key,JSON.stringify(value));
 },{key});
 await form.getByRole('button',{name:'Save changes',exact:true}).click();
 await form.getByRole('alert').filter({hasText:'Changes could not be saved'}).waitFor();
 assert.equal(await form.getByLabel('Amount',{exact:true}).inputValue(),'5');
 assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).expenses[0].amount,key),2500);
 await form.getByRole('button',{name:'Cancel'}).click();
 await calendar.getByRole('button',{name:'Edit expense Lunch',exact:true}).click();
 assert.equal(await form.getByLabel('Amount',{exact:true}).inputValue(),'25');
 await form.getByLabel('Amount',{exact:true}).fill('26');
 await form.getByRole('button',{name:'Save changes',exact:true}).click();
 await form.waitFor({state:'detached'});
 assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).expenses[0].amount,key),2600);
});

test('Daily Spending and planned budget forms reject a stale amount, then accept a reviewed edit',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:900,height:800}});
 const page=await context.newPage(),other=await context.newPage();
 const day='2026-12-22',ledger='wanderwhiz.trip.v1',plans='wander.pip.itineraries.v1';
 for(const p of [page,other]){
  await p.clock.setFixedTime(new Date('2026-12-22T12:00:00Z'));
  await p.route('**/*',r=>new URL(r.request().url()).origin===base.origin?r.continue():r.abort());
 }
 await page.goto(base.origin+'/trip#trip-spending');
 await page.evaluate(({ledger,plans,day})=>{
  localStorage.setItem(ledger,JSON.stringify({currency:'AUD',currencyManual:true,expenses:[],budget:10000,budgets:{AUD:10000}}));
  localStorage.setItem(plans,JSON.stringify([{id:'budget-conflict',name:'Budget journey',destination:'Melbourne, Australia',currency:'AUD',budget:100,startDate:day,source:'manual',days:[{id:'d1',day:1,items:[]}]}]));
  window.dispatchEvent(new Event('wander-workspace-applied'));
 },{ledger,plans,day});
 await page.reload();
 await other.goto(base.origin+'/trip#trip-spending');
 const limit=page.getByRole('region',{name:'Spending limit'});
 await limit.getByRole('button',{name:'Edit',exact:true}).click();
 await limit.getByRole('textbox',{name:'Spending limit',exact:true}).fill('150');
 await other.evaluate(ledger=>{
  const raw=JSON.parse(localStorage.getItem(ledger));raw.budget=20000;raw.budgets.AUD=20000;localStorage.setItem(ledger,JSON.stringify(raw));
 },ledger);
 await limit.getByRole('button',{name:'Save',exact:true}).click();
 await limit.getByRole('status').filter({hasText:/The limit changed/}).waitFor();
 assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).budgets.AUD,ledger),20000);
 await limit.getByRole('button',{name:'Cancel',exact:true}).click();
 await limit.getByRole('button',{name:'Edit',exact:true}).click();
 assert.equal(await limit.getByRole('textbox',{name:'Spending limit',exact:true}).inputValue(),'200');
 await limit.getByRole('textbox',{name:'Spending limit',exact:true}).fill('210');
 await limit.getByRole('button',{name:'Save',exact:true}).click();
 await limit.getByRole('status').filter({hasText:'Limit saved.'}).waitFor();
 assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).budgets.AUD,ledger),21000);

 await page.getByRole('navigation',{name:'Daily Spending views'}).getByRole('link',{name:'Trip Budgets',exact:true}).click();
 const planned=page.getByRole('region',{name:'Trip budgets'});
 await planned.getByLabel('Trip for budget').selectOption('budget-conflict');
 const form=planned.getByRole('form',{name:'Edit planned budget'});
 const input=form.getByRole('textbox',{name:'Planned budget (AUD)',exact:true});
 await input.fill('125');
 await other.evaluate(plans=>{
  const raw=JSON.parse(localStorage.getItem(plans));raw[0].budget=250;localStorage.setItem(plans,JSON.stringify(raw));
 },plans);
 await form.getByRole('button',{name:'Save planned budget'}).click();
 await form.getByRole('alert').waitFor();
 assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key))[0].budget,plans),250);
 await form.getByRole('button',{name:'Reload latest budget'}).click();
 assert.equal(await input.inputValue(),'250');
 await input.fill('260');
 await form.getByRole('button',{name:'Save planned budget'}).click();
 await form.getByRole('status').filter({hasText:'Budget saved'}).waitFor();
 assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key))[0].budget,plans),260);
});
