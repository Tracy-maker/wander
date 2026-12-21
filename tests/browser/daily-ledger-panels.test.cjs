const {revealReceiptDetails}=require('./receipt-details.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));

const date='2026-12-15',key='wanderwhiz.trip.v1';
const rows=count=>Array.from({length:count},(_,i)=>({id:'payment-'+i,name:'Ledger payment '+i,amount:350,currency:'AUD',day:date,category:'Food'}));
async function openLedger(browser,width,count){
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce',timezoneId:'Australia/Melbourne'});
 page.setDefaultTimeout(12000);
 await page.clock.setFixedTime(new Date('2026-12-15T02:00:00Z'));
 await page.addInitScript(({key,expenses})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({expenses,currency:'AUD',currencyManual:true}));},{key,expenses:rows(count)});
 await page.route('**/*',r=>new URL(r.request().url()).origin===base.origin?r.continue():r.abort());
 await page.goto(base.origin+'/trip?spendingDate='+date+'#trip-spending');
 const calendar=page.getByRole('region',{name:'Monthly spending calendar'});
 await calendar.getByRole('heading',{name:'My spending calendar'}).waitFor();
 return {page,calendar,records:calendar.getByRole('region',{name:'Expense records'})};
}
function geometry(page){
 return page.evaluate(()=>{
  const absolute=(selector)=>{
   const r=document.querySelector(selector).getBoundingClientRect();
   return {y:r.top+window.scrollY,h:r.height};
  };
  return {
   calendar:absolute('.ww-calendar-grid'),
   summary:absolute('.ww-calendar-summary'),
   log:absolute('.ww-daily-log'),
  };
 });
}
test('Daily Spending keeps calendar and shared totals stable from zero to many and edits or deletes scrolled records',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 let baseline;
 for(const count of [0,1,3,12]){
  const {page,calendar,records}=await openLedger(browser,1440,count);
  if(count)await records.getByRole('article').nth(count-1).waitFor({state:'attached'});
  else await records.getByText('No expenses recorded.').waitFor();
  const measure=await geometry(page);
  if(!baseline)baseline=measure;
  else for(const name of ['calendar','summary','log']){
   assert.ok(Math.abs(measure[name].y-baseline[name].y)<=2,`${name} y with ${count}: ${JSON.stringify([baseline,measure])}`);
   if(name==="calendar")assert.ok(Math.abs(measure[name].h-baseline[name].h)<=2,JSON.stringify([baseline,measure]));
  }
  assert.equal(await records.getByRole('navigation').count(),0);
  if(process.env.DAILY_LEDGER_SCREENSHOTS&&[0,12].includes(count)){
   await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0)});
   await page.screenshot({path:process.env.DAILY_LEDGER_SCREENSHOTS+'/daily-1440-'+count+'.png',fullPage:true,animations:'disabled'});
  }
  if(count===12){
   assert.equal(await records.evaluate(el=>getComputedStyle(el).overflowY),'auto');
   const atRest=await records.evaluate(el=>Array.from(el.querySelectorAll('article')).filter(card=>card.getBoundingClientRect().bottom<=el.getBoundingClientRect().bottom+1).length);
   assert.equal(atRest,3);
   await calendar.locator('.ww-ledger-totals').getByText(/42\.00/).waitFor();
   const ledgerDetails=calendar.getByText('By category',{exact:true});
   await ledgerDetails.click();
   await calendar.locator('.ww-calendar-category-detail').getByText(/42\.00/).waitFor();
   await ledgerDetails.click();
   await page.waitForFunction(()=>document.querySelector('.ww-ledger-records .ww-scroll-panel-viewport')?.tabIndex===0);
   await records.hover();
   await page.mouse.wheel(0,140);
   await page.waitForFunction(()=>document.querySelector('.ww-ledger-records .ww-scroll-panel-viewport').scrollTop>0);
   await records.focus();
   await page.keyboard.press('End');
   await page.waitForFunction(()=>{
    const el=document.querySelector('.ww-ledger-records .ww-scroll-panel-viewport');
    return el.scrollHeight-el.clientHeight-el.scrollTop<=2;
   });
   const old=records.getByRole('article').filter({hasText:'Ledger payment 11'});
   await old.getByRole('button',{name:'Edit expense Ledger payment 11'}).click();
   const editor=records.getByRole('form',{name:'Edit expense'});
   await editor.getByRole('textbox',{name:'Expense name'}).fill('Edited ledger payment');
   await editor.getByRole('button',{name:'Save changes'}).click();
   await records.getByText('Edited ledger payment',{exact:true}).waitFor();
   const edited=records.getByRole('article').filter({hasText:'Edited ledger payment'});
   await edited.getByRole('button',{name:/Edited ledger payment.*Food/}).click();
   page.once('dialog',d=>d.accept());
   await edited.getByRole('button',{name:'Delete expense Edited ledger payment'}).click();
   await edited.waitFor({state:'detached'});
   assert.equal(await records.getByRole('article').count(),11);
   const after=await geometry(page);
   assert.ok(Math.abs(after.summary.y-measure.summary.y)<=2);
   const totals=page.getByRole('region',{name:'Spending totals',exact:true});
   await calendar.getByRole('button',{name:'Previous month'}).click();
   await calendar.getByText('November 2026 spending',{exact:true}).waitFor();
   await totals.getByText('This Month · December 2026',{exact:true}).waitFor();
   await calendar.getByRole('button',{name:'Today',exact:true}).click();
   await totals.getByText('This Month · December 2026',{exact:true}).waitFor();
  }
  await page.close();
 }
});
for(const width of [320,375,390,430,768,1024,1280,1440,1920])test('Daily Spending responsive form and expense list at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const {page,records}=await openLedger(browser,width,6);
 await records.getByText('Ledger payment 0',{exact:true}).waitFor();
 const form=page.getByRole('form',{name:'Log an expense'});
 const formRows=await Promise.all([form.getByLabel('Expense amount').boundingBox(),form.getByLabel('Expense currency').boundingBox()]);
 if(width>=1024)assert.ok(Math.abs(formRows[0].y-formRows[1].y)<=2);
 else {
  await records.locator("..").getByText("Scroll to see more").waitFor();
  await records.press("End");
  await page.waitForFunction(()=>document.activeElement.scrollTop>0);
 }
 for(const scale of ['100%','200%']){
  await page.evaluate(scale=>document.documentElement.style.fontSize=scale,scale);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }
 if(width===390){
  await page.evaluate(()=>document.documentElement.style.fontSize='100%');
  await form.getByLabel('Expense currency').selectOption('JPY');
  await form.getByLabel('Expense amount').fill('250');
  await revealReceiptDetails(form);await form.getByLabel('Purchase name').fill('Everyday train');
  await form.getByRole('button',{name:'Add expense'}).click();
  await records.getByText('Everyday train',{exact:true}).waitFor();
  const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).expenses.find(e=>e.name==='Everyday train'),key);
  assert.equal(saved.currency,'JPY');
  assert.ok(!saved.itineraryId);
  if(process.env.DAILY_LEDGER_SCREENSHOTS){
   await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0)});
   await page.screenshot({path:process.env.DAILY_LEDGER_SCREENSHOTS+'/daily-390.png',fullPage:true,animations:'disabled'});
  }
 }
});

test('quick receipt entry keeps optional purchase information collapsed and accessible by keyboard',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const {page,records}=await openLedger(browser,390,0);
 const form=page.getByRole('form',{name:'Log an expense'});
 const details=form.locator('.ww-receipt-details');
 assert.equal(await details.evaluate(el=>el.open),false);
 const name=form.getByLabel('Purchase name',{exact:true});
 assert.equal(await name.isVisible(),false);
 assert.equal(await form.getByLabel('Expense amount').isVisible(),true);
 assert.equal(await form.getByLabel('Expense category').isVisible(),true);
 await details.locator('summary').focus();
 await page.keyboard.press('Enter');
 assert.equal(await name.isVisible(),true);
 await name.fill('Keyboard receipt');
 await form.getByLabel('Expense amount').fill('12.34');
 await form.getByRole('button',{name:'Add expense',exact:true}).click();
 await records.getByText('Keyboard receipt',{exact:true}).waitFor();
 const saved=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).expenses[0],key);
 assert.equal(saved.amount,1234);
 assert.equal(saved.currency,'AUD');
});
