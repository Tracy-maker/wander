const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
if(!['localhost','127.0.0.1'].includes(base.hostname))throw Error('Only run against the local app');
const key='wanderwhiz.trip.v1';
const day='2027-04-06';

test('Daily Spending guards capacity against the fresh ledger, and keeps the draft for retry',async t=>{
 const browser=await chromium.launch();
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});
 await page.clock.setFixedTime(new Date(day+'T12:00:00Z'));
 await page.route('**/*',r=>new URL(r.request().url()).origin!==base.origin?r.abort():
  r.request().url().includes('/api/')?r.fulfill({status:503,json:{}}):r.continue());
 const existing=Array.from({length:500},(_,i)=>({id:'payment-'+i,name:'Fixture payment '+i,amount:100+i,category:'Food',day,currency:'AUD'}));
 await page.addInitScript(({key,existing})=>localStorage.setItem(key,JSON.stringify({
  currency:'AUD',currencyManual:true,saved:[],days:{},budgets:{},budget:0,expenses:existing.slice(0,499),
 })),{key,existing});
 await page.goto(base.origin+'/trip?spendingDate='+day+'#trip-log');
 const form=page.getByRole('form',{name:'Log an expense',exact:true});
 const amount=form.getByRole('textbox',{name:'Expense amount',exact:true});
 const currency=form.getByLabel('Expense currency',{exact:true});
 await currency.selectOption('AUD');
 await amount.fill('8.25');
 await form.getByText('Receipt details').click();
 const name=form.getByLabel('Purchase name',{exact:true});
 await name.fill('Still in the form');
 // Model a newer write without its storage notification reaching the view.
 await page.evaluate(({key,row})=>{
  const ledger=JSON.parse(localStorage.getItem(key));ledger.expenses.push(row);
  localStorage.setItem(key,JSON.stringify(ledger));
 },{key,row:existing.at(-1)});
 const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).expenses,key);
 await form.getByRole('button',{name:'Add expense',exact:true}).click();
 await form.getByText('Your expense list is full.',{exact:true}).waitFor();
 assert.deepEqual(await read(),existing);
 assert.equal(await amount.inputValue(),'8.25');
 assert.equal(await name.inputValue(),'Still in the form');
 assert.equal(await form.getByText('Expense added.',{exact:true}).count(),0);
 await page.evaluate(k=>{
  const ledger=JSON.parse(localStorage.getItem(k));ledger.expenses.pop();
  localStorage.setItem(k,JSON.stringify(ledger));
 },key);
 await form.getByRole('button',{name:'Add expense',exact:true}).click();
 await form.getByText('Expense added.',{exact:true}).waitFor();
 const saved=await read();
 assert.deepEqual(saved.slice(0,499),existing.slice(0,499));
 assert.equal(saved.length,500);
 assert.equal(saved.at(-1).amount,825);
 assert.equal(saved.at(-1).currency,'AUD');
 assert.equal(saved.at(-1).name,'Still in the form');
});
