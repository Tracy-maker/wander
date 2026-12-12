const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');

test('both itinerary saves give nearby feedback, survive reload, and report storage failure without changing values',async t=>{
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());
 const tripKey='wander.pip.itineraries.v1', ledgerKey='wanderwhiz.trip.v1';
 for(const width of [390,1280]){
  const p=await browser.newPage({viewport:{width,height:900}});p.setDefaultTimeout(8000);
  await p.addInitScript(({tripKey,ledgerKey})=>{
   if(sessionStorage.getItem('settings-fixture'))return;
   sessionStorage.setItem('settings-fixture','1');
   localStorage.setItem(tripKey,JSON.stringify([{id:'osaka',destination:'Osaka',currency:'JPY',budget:50000,startDate:'2028-04-12',days:[{items:[]}]}]));
   localStorage.setItem(ledgerKey,JSON.stringify({currency:'JPY',currencyManual:true,expenses:[{id:'shoes',name:'Shoes',amount:3900,day:'2028-04-12',category:'Other',currency:'JPY'}]}));
  },{tripKey,ledgerKey});
  await p.goto(base+'/trip/pip/osaka');
  const settings=p.getByText('Plan settings',{exact:true});
  await settings.click();
  const budget=p.getByRole('form',{name:'Edit planned budget',exact:true}),notes=p.getByRole('form',{name:'Travel notes',exact:true});
  const budgetInput=budget.getByLabel('Planned budget (JPY)',{exact:true}),near=notes.getByLabel('Staying near (optional)',{exact:true}),transport=notes.getByLabel('Transport (optional)',{exact:true});
  await budgetInput.fill('200000');await budget.getByRole('button',{name:'Save planned budget',exact:true}).click();
  await budget.getByRole('status').filter({hasText:'Budget saved: JPY 200,000.'}).waitFor();
  await near.fill('Near Namba Station');
  await transport.fill('Flight and train');
  await notes.getByRole('button',{name:'Save travel notes',exact:true}).click();
  await notes.getByRole('status').filter({hasText:'Travel notes saved.'}).waitFor();
  await p.reload();await settings.click();
  assert.equal(await budgetInput.inputValue(),'200000');
  assert.equal(await near.inputValue(),'Near Namba Station');
  assert.equal(await transport.inputValue(),'Flight and train');
  await p.evaluate(key=>{
   const write=Storage.prototype.setItem;
   Storage.prototype.setItem=function(k,value){if(k===key)throw new DOMException('Storage is full','QuotaExceededError');return write.call(this,k,value);};
  },tripKey);
  await budgetInput.fill('123');
  await budget.getByRole('button',{name:'Save planned budget',exact:true}).click();
  await budget.getByRole('alert').filter({hasText:'Could not save the planned budget'}).waitFor();
  await near.fill('Different area');
  await notes.getByRole('button',{name:'Save travel notes',exact:true}).click();
  await notes.getByRole('alert').filter({hasText:'Could not save the travel notes'}).waitFor();
  const data=await p.evaluate(({tripKey,ledgerKey})=>({plan:JSON.parse(localStorage.getItem(tripKey))[0],expense:JSON.parse(localStorage.getItem(ledgerKey)).expenses[0]}),{tripKey,ledgerKey});
  assert.equal(data.plan.budget,200000);
  assert.equal(data.plan.accommodation,'Near Namba Station');
  assert.equal(data.expense.amount,3900);
  await p.close();
 }
});
