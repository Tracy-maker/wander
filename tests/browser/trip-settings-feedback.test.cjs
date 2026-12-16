const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');

for(const width of [390,1280])test('both itinerary saves give nearby feedback, survive reload, and report storage failure without changing values at '+width,async t=>{
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());
 const tripKey='wander.pip.itineraries.v1', ledgerKey='wanderwhiz.trip.v1';
  const p=await browser.newPage({viewport:{width,height:900}});p.setDefaultTimeout(8000);
  await p.addInitScript(({tripKey,ledgerKey})=>{
   if(sessionStorage.getItem('settings-fixture'))return;
   sessionStorage.setItem('settings-fixture','1');
   localStorage.setItem(tripKey,JSON.stringify([{id:'osaka',destination:'Osaka',currency:'JPY',budget:50000,startDate:'2028-04-12',days:[{items:[]}]}]));
   localStorage.setItem(ledgerKey,JSON.stringify({currency:'JPY',currencyManual:true,expenses:[{id:'shoes',name:'Shoes',amount:3900,day:'2028-04-12',category:'Other',currency:'JPY'}]}));
  },{tripKey,ledgerKey});
  await p.goto(base+'/trip/pip/osaka');
  const settings=p.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Settings',exact:true});
  await p.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Settings',exact:true}).click();
  const moneyLink=p.getByRole('link',{name:'View trip budget',exact:true});
  const [downloadBox,budgetBox]=await Promise.all([p.getByRole('button',{name:'Download trip plan',exact:true}).boundingBox(),moneyLink.boundingBox()]);
  assert.ok(downloadBox.x<budgetBox.x&&Math.abs(downloadBox.y-budgetBox.y)<1&&Math.abs(downloadBox.height-budgetBox.height)<1);
  await moneyLink.getByText('Planned budget',{exact:true}).waitFor();
  await moneyLink.getByText('JPY 50,000',{exact:true}).waitFor();
  const returnPlan=p.getByRole('region',{name:'Trip budgets',exact:true}).getByRole('link',{name:'Open plan',exact:true});
  await moneyLink.click();
  const budget=p.getByRole('form',{name:'Edit planned budget',exact:true}),notes=p.getByRole('form',{name:'Stay and transport',exact:true});
  const budgetInput=budget.getByLabel('Planned budget (JPY)',{exact:true}),near=notes.getByLabel('Staying near (optional)',{exact:true}),transport=notes.getByLabel('Transport (optional)',{exact:true});
  await budgetInput.fill('200000');await budget.getByRole('button',{name:'Save planned budget',exact:true}).click();
  await budget.getByRole('status').filter({hasText:'Budget saved: JPY 200,000.'}).waitFor();
  await returnPlan.click();
  await p.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Settings',exact:true}).click();
  await moneyLink.getByText('JPY 200,000',{exact:true}).waitFor();
  const summary=p.getByRole('dialog',{name:'Stay & transport',exact:true});
  const trigger=p.getByRole('button',{name:'Stay & transport',exact:true});
  await p.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Day & Map',exact:true}).click();
  await p.getByRole('button',{name:'Add stay & transport',exact:true}).click();
  await near.fill('Near Namba Station');
  await transport.fill('Flight and train');
  await notes.getByRole('button',{name:'Save stay & transport',exact:true}).click();
  await notes.getByRole('status').filter({hasText:'Stay and transport saved.'}).waitFor();
  await summary.getByRole('button',{name:'Close',exact:true}).click();
  assert.equal(await summary.count(),0);

  await trigger.click();
  await summary.getByText('For the whole trip',{exact:true}).waitFor();
  await summary.getByText('Near Namba Station',{exact:true}).waitFor();
  await summary.getByText('Flight and train',{exact:true}).waitFor();
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await summary.getByRole('button',{name:'Edit stay & transport',exact:true}).click();
  await near.waitFor();
  await p.reload();await trigger.click();await summary.getByRole('button',{name:'Edit stay & transport',exact:true}).click();
  assert.equal(await near.inputValue(),'Near Namba Station');
  assert.equal(await transport.inputValue(),'Flight and train');
  await p.evaluate(key=>{
   const write=Storage.prototype.setItem;
   Storage.prototype.setItem=function(k,value){if(k===key)throw new DOMException('Storage is full','QuotaExceededError');return write.call(this,k,value);};
  },tripKey);
  await near.fill('Different area');
   await notes.getByRole('button',{name:'Save stay & transport',exact:true}).click();
  await notes.getByRole('alert').filter({hasText:'Could not save stay and transport'}).waitFor();
  await summary.getByRole('button',{name:'Close',exact:true}).click();
  await trigger.click();
  await summary.getByText('Near Namba Station',{exact:true}).waitFor();
  await summary.getByRole('button',{name:'Close',exact:true}).click();
  await settings.click();
  const settingsBounds=await p.evaluate(()=>{
   const field=document.querySelector('.ww-itinerary-plan-detail input[type="date"]').getBoundingClientRect();
   const card=document.querySelector('.ww-trip-plan-sidebar').getBoundingClientRect();
   return {inside:field.left>=card.left&&field.right<=card.right,viewport:document.documentElement.scrollWidth<=innerWidth};
  });
  assert.equal(settingsBounds.inside,true);assert.equal(settingsBounds.viewport,true);
  p.once('dialog',async dialog=>{assert.match(dialog.message(),/Permanently delete.* cannot be undone/i);await dialog.dismiss();});
  await p.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Settings',exact:true}).click();
 await p.getByRole('button',{name:'Delete plan',exact:true}).click();
  await moneyLink.click();
  assert.equal(await budgetInput.inputValue(),'200000');
  await budgetInput.fill('123');
  await budget.getByRole('button',{name:'Save planned budget',exact:true}).click();
  await budget.getByRole('alert').filter({hasText:'Could not save the planned budget'}).waitFor();
  const data=await p.evaluate(({tripKey,ledgerKey})=>({plan:JSON.parse(localStorage.getItem(tripKey))[0],expense:JSON.parse(localStorage.getItem(ledgerKey)).expenses[0]}),{tripKey,ledgerKey});
  assert.equal(data.plan.budget,200000);
  assert.equal(data.plan.accommodation,'Near Namba Station');
  assert.equal(data.expense.amount,3900);
  await p.close();
});

test('planning Osaka from Melbourne uses the selected trip currency and the calendar opens the correct itinerary day',async t=>{
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());
 const context=await browser.newContext({geolocation:{latitude:-37.81,longitude:144.96},permissions:['geolocation'],viewport:{width:390,height:900}});
 const p=await context.newPage();p.setDefaultTimeout(8000);
 await p.route('**/api/trip-location?*',route=>route.fulfill({json:{country:'AU',currency:'AUD'}}));
 await p.addInitScript(()=>{
  if(sessionStorage.getItem('trip-currency-fixture'))return;sessionStorage.setItem('trip-currency-fixture','1');
  const stop=(title,estimate)=>({title,estimate,time:'10:00'});
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([
   {id:'osaka',destination:'Osaka',name:'Osaka weekend',currency:'JPY',budget:50000,startDate:'2028-04-12',days:[{items:[stop('Castle',10000)]},{items:[stop('Osaka museum',5000)]}]},
   {id:'tokyo',destination:'Tokyo',name:'Tokyo week',currency:'AUD',budget:900,startDate:'2028-04-13',days:[{items:[stop('Tokyo park',25)]}]},
  ]));
 });
 await p.goto(base+'/trip?plan=osaka&spendingDate=2028-04-12#trip-budget');
 const ledger=p.getByRole('region',{name:'Daily log',exact:true}),money=p.getByRole('region',{name:'Trip budgets',exact:true});
 await p.getByRole('navigation',{name:'Daily Spending views'}).getByRole('link',{name:'Record Spending'}).click();
 await ledger.getByRole('button',{name:/Use local currency/}).click();
 await ledger.getByText('Local currency: AUD.',{exact:true}).waitFor();
 await p.getByRole('navigation',{name:'Daily Spending views'}).getByRole('link',{name:'Insights & Reports'}).click();
 await money.getByText('JPY 15,000',{exact:true}).waitFor();
 await money.getByText('JPY 35,000',{exact:true}).waitFor();
 await p.getByRole('navigation',{name:'Daily Spending views'}).getByRole('link',{name:'Record Spending'}).click();
 assert.equal(await ledger.getByLabel('Budget currency',{exact:true}).inputValue(),'AUD');
 const calendar=p.getByRole('region',{name:'Monthly spending calendar'});
 await calendar.getByRole('button',{name:'Spending on 2028-04-13',exact:true}).click();
 const linked=p.getByRole('complementary',{name:'Trips on the selected date',exact:true});
 assert.equal(await linked.getByRole('link').count(),2);
 await linked.getByRole('heading',{name:'Trips on 2028-04-13',exact:true}).waitFor();
 const sizes=await p.evaluate(()=>({
  picker:getComputedStyle(document.querySelector('.ww-trip-budget-picker select')).fontSize,
  link:getComputedStyle(document.querySelector('.ww-trip-day-matches a')).fontSize,
  overflow:document.documentElement.scrollWidth>innerWidth,
 }));
 assert.ok(parseFloat(sizes.picker)<=15&&parseFloat(sizes.link)<=15);
 assert.equal(sizes.overflow,false);
 await linked.getByRole('link',{name:'Osaka weekend · Osaka',exact:true}).click();
 await p.getByRole('heading',{name:'Day 2 · 2028-04-13',exact:true}).waitFor();
 await p.getByRole('heading',{name:'Osaka museum',exact:true}).waitFor();
 assert.equal(await p.getByRole('heading',{name:'Tokyo park',exact:true}).count(),0);
 await p.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Settings',exact:true}).click();
 assert.equal(await p.getByRole('button',{name:'Save planned budget',exact:true}).count(),0);
 await p.getByRole('link',{name:'View trip budget',exact:true}).click();
 await money.getByLabel('Trip for budget',{exact:true}).selectOption('tokyo');
 await money.getByText('AUD 25',{exact:true}).waitFor();
 await p.getByRole('navigation',{name:'Daily Spending views'}).getByRole('link',{name:'Record Spending'}).click();
 assert.equal(await ledger.getByLabel('Budget currency',{exact:true}).inputValue(),'AUD');
});
