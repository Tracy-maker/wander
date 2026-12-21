const {revealReceiptDetails}=require('./receipt-details.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');

test('a Melbourne to Bali travel day asks again for each payment and keeps both currencies',async t=>{
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());
 for(const width of [390,1280]){
  const p=await browser.newPage({viewport:{width,height:900}});p.setDefaultTimeout(8000);
  await p.clock.setFixedTime(new Date('2028-04-14T12:00:00Z'));
  await p.addInitScript(()=>{
   if(sessionStorage.getItem('test-currency-day'))return;sessionStorage.setItem('test-currency-day','1');
   localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',currencyManual:true,budgets:{AUD:40000}}));
   localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([
    {id:'melb',name:'Before the flight',destination:'Melbourne',currency:'AUD',budget:0,startDate:'2028-04-11',days:[{items:[]},{items:[]}]},
    {id:'bali',name:'Bali holiday',destination:'Bali',currency:'AUD',budget:1000,startDate:'2028-04-12',days:[{items:[]},{items:[]}]},
   ]));
  });
  await p.goto(base+'/trip?spendingDate=2028-04-11#trip-spending');
  const calendar=p.getByRole('region',{name:'Monthly spending calendar',exact:true});
  const dialog=p.getByRole('dialog',{name:'Travel-day currency reminder',exact:true});
  const form=p.getByRole('form',{name:'Log an expense',exact:true}),paid=form.getByLabel('Expense currency',{exact:true});
  assert.equal(await paid.inputValue(),'AUD');
  const tracker=p.getByLabel('Budget currency',{exact:true});
  await tracker.selectOption('AUD');
  await calendar.getByRole('button',{name:'Spending on 2028-04-12',exact:true}).click();
  assert.equal(await dialog.isVisible(),false,'choosing a date to review must not open the expense dialog');
  await p.getByRole('link',{name:'Log an expense',exact:true}).click();
  await dialog.waitFor();
  assert.equal(await p.getByLabel('Log date',{exact:true}).inputValue(),'2028-04-12','opening the log keeps the date selected in the calendar');
  assert.match(await dialog.innerText(),/Melbourne \(AUD\).*Bali \(IDR\)/s);
  if(width===390){
   await dialog.getByRole('button',{name:'AUD · Melbourne',exact:true}).click();
   assert.equal(await paid.inputValue(),'AUD');
   assert.equal(await tracker.inputValue(),'AUD');
  }else{
   await dialog.getByRole('button',{name:'Choose later',exact:true}).click();
   assert.equal(await paid.inputValue(),'');
   await form.getByRole('button',{name:'Add expense',exact:true}).click();
   await form.getByRole('alert').filter({hasText:'Choose the currency on your receipt.'}).waitFor();
  }
  const category=form.getByLabel('Expense category',{exact:true}),kind=form.getByLabel('Expense type',{exact:true});
  await category.selectOption('Tickets');
  assert.equal(await kind.getByRole('option',{name:'Park admission',exact:true}).count(),1);
  assert.equal(await kind.getByRole('option',{name:'Museum admission',exact:true}).count(),1);
  for(const [code,place,amount] of [['AUD','Airport coffee','7.25'],['IDR','Bali dinner','85000']]){
   await paid.selectOption(code);
   assert.equal(await tracker.inputValue(),code);
   const attribution=form.getByLabel('Expense itinerary',{exact:true});
   assert.equal(await attribution.inputValue(),'@choose');
   await revealReceiptDetails(form);await attribution.selectOption(code==='AUD'?'melb':'bali');
   await category.selectOption(code==='AUD'?'Fuel':'Groceries');
   await revealReceiptDetails(form);await kind.selectOption(code==='AUD'?'Petrol':'Supermarket');
   await revealReceiptDetails(form);await form.getByLabel('Purchase name',{exact:true}).fill(place);
   await form.getByLabel('Expense amount',{exact:true}).fill(amount);
   await form.getByRole('button',{name:'Add expense',exact:true}).click();
   assert.equal(await paid.inputValue(),'');
   assert.equal(await tracker.inputValue(),code);
  }
  const data=await p.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')));
  assert.deepEqual(data.expenses.map(e=>[e.name,e.currency,e.amount,e.day,e.itineraryId]),[['Airport coffee','AUD',725,'2028-04-12','melb'],['Bali dinner','IDR',8500000,'2028-04-12','bali']]);
  assert.deepEqual(data.expenses.map(e=>e.category),['Fuel','Groceries']);
  assert.equal(data.budgets.AUD,40000);
  assert.equal(data.currency,'AUD');
  const selected=calendar.getByRole('button',{name:'Spending on 2028-04-12',exact:true});
  assert.doesNotMatch(await selected.innerText(),/AUD|IDR/);
  const dayDetails=calendar.locator('.ww-calendar-detail');
  assert.match(await dayDetails.innerText(),/AUD/);assert.match(await dayDetails.innerText(),/IDR/);
  await calendar.getByRole('button',{name:'Spending on 2028-04-13',exact:true}).click();
  assert.equal(await paid.inputValue(),'IDR','Bali expenses default to IDR even though its planning budget is in AUD');
  assert.equal(await tracker.inputValue(),'IDR','tracker respects the prior selected currency if the Bali trip is continuing');
  await calendar.getByRole('button',{name:'Spending on 2028-04-11',exact:true}).click();
  assert.equal(await tracker.inputValue(),'AUD','viewing the previous day preserves its tracker currency');
  await calendar.getByRole('button',{name:'Spending on 2028-04-12',exact:true}).click();
  assert.equal(await dialog.isVisible(),false,'dismissal is not repeated for that date');
  assert.equal(await paid.inputValue(),'');
  await p.close();
 }
});
