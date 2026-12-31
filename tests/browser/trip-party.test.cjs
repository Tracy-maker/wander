const {openPlanPage}=require('./my-plan-navigation.cjs');
const {test}=require('node:test'), assert=require('node:assert/strict'),{chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname)) throw Error('Use an isolated local server.');

for(const width of [390,1280]){
 test('Manual group budget preserves total, estimates per person and edits only the selected trip at '+width,async()=>{
  const browser=await chromium.launch();
  try{
   const page=await browser.newPage({viewport:{width,height:900},locale:'en-US'});
   page.setDefaultTimeout(7000);
   const storageKey='wander.pip.itineraries.v1';
   const legacy={id:'old-trip',destination:'Rome',name:'Earlier trip',startDate:'2027-05-20',days:[{items:[]}],currency:'EUR',budget:500};
   const large={...legacy,id:'large-group',name:'Earlier large group',travelerCount:30};
   await page.addInitScript(({storageKey,legacy,large})=>{
    if(!localStorage.getItem(storageKey))localStorage.setItem(storageKey,JSON.stringify([legacy,large]));
   },{storageKey,legacy,large});
   await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
   await page.goto(base+'/trip#trip-starter');
   const form=page.getByRole('form',{name:'Create a starter itinerary'});
   await form.getByText('Optional trip details',{exact:true}).click();
   const travelers=form.getByRole('combobox',{name:'Travelers (optional)'});
   assert.equal(await travelers.inputValue(),'1');
   assert.deepEqual(await travelers.locator('option').evaluateAll(o=>o.map(opt=>opt.value)),['1','2','3','4','5','6']);
   await form.getByLabel('Destination',{exact:true}).fill('Dalian');
   await form.getByLabel('Start date',{exact:true}).fill('2027-05-29');
   await travelers.selectOption('3');
   await form.getByRole('combobox',{name:'Budget choice'}).selectOption('amount');
   // The traveler explicitly chooses CNY; destination no longer silently denominates the budget.
   await form.getByLabel('Budget currency').selectOption('CNY');
   await form.getByLabel('Planned group amount').fill('1000');
   if(!await form.getByLabel('Departure city',{exact:true}).inputValue())await form.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
   await form.getByRole('button',{name:'Review trip'}).click();
   const review=page.getByRole('region',{name:'Review your trip'});
   await review.getByText('3 travelers',{exact:true}).waitFor();
   await review.getByText('Group budget: CNY 1000',{exact:true}).waitFor();
   await review.getByText('Estimated per person: CNY 333.33',{exact:true}).waitFor();
   await review.getByRole('button',{name:'Save to My Trip'}).click();
   await page.waitForURL(url=>url.pathname.startsWith('/trip/pip/')&&!url.pathname.endsWith('old-trip'));
   await page.getByRole('link',{name:'Overview',exact:true}).click();
   await page.getByText(/Dalian, China · 3 travelers/).waitFor();
   const groupURL=page.url();
   await openPlanPage(page,'Settings');
   await page.getByRole('combobox',{name:'Travelers',exact:true}).selectOption('4');
   await page.getByText(/Dalian, China · 4 travelers/).waitFor();
   await page.getByRole('link',{name:'View trip budget',exact:true}).click();
   await page.getByRole('region',{name:'My Spending'}).getByText('Estimated per person: CNY 250.00',{exact:true}).waitFor();
   await page.getByRole('region',{name:'My Spending'}).getByText(/1,000.*CNY/).first().waitFor();
   const rows=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),storageKey);
   assert.equal(rows[0].budget,1000);assert.equal(rows[0].travelerCount,4);assert.deepEqual(rows[1],legacy);assert.deepEqual(rows[2],large);
   await page.goto(base+'/trip/pip/old-trip');
   await openPlanPage(page,'Settings');
   assert.equal(await page.getByRole('combobox',{name:'Travelers',exact:true}).inputValue(),'1');
   await page.goto(base+'/trip/pip/large-group');
   await page.getByRole('link',{name:'Overview',exact:true}).click();
   await page.getByText(/Rome.* · 30 travelers/).waitFor();
   await openPlanPage(page,'Settings');
   const saved=page.getByRole('combobox',{name:'Travelers',exact:true});
   assert.equal(await saved.inputValue(),'30');
   assert.equal(await saved.locator('option[value="30"]').evaluate(option=>option.disabled),true);
   await page.getByText('Saved headcount kept. Changes are limited to 1–6 travelers.',{exact:true}).waitFor();
   await saved.selectOption('6');
   await page.getByText(/Rome.* · 6 travelers/).waitFor();
   const updated=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),storageKey);
   assert.equal(updated[2].budget,500);assert.equal(updated[2].travelerCount,6);
   await page.goto(groupURL);await page.getByRole('link',{name:'Overview',exact:true}).click();await page.locator('.ww-trip-detail-head').getByText(/^Dalian, China · 4 travelers · 2027-05-29/).waitFor();
  }finally{await browser.close();}
 });
}

test('Pip guided review offers optional group size without introducing a new step or making payments',async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,locale:'en-US'});
  page.setDefaultTimeout(7000);
  let ai=0;
  await page.route('**/*',r=>{
   const url=new URL(r.request().url());
   if(url.pathname==='/api/travel-agent'){ai++;return r.abort();}
   return url.origin===new URL(base).origin?r.continue():r.abort();
  });
  await page.route('**/api/events?*',r=>r.fulfill({json:{events:[],holidays:[]}}));
  await page.route('**/api/discover?*',r=>r.fulfill({json:{places:[]}}));
  await page.goto(base+'/trip');
  await page.getByRole('button',{name:'Ask Pip to plan',exact:true}).tap();
  const pip=page.getByRole('complementary',{name:'Pip travel assistant'});
  await pip.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
  await pip.getByRole('button',{name:'Next',exact:true}).tap();
  await pip.getByRole('combobox',{name:'Destination'}).fill('Tokyo');
  await pip.getByRole('button',{name:'Next',exact:true}).tap();
  await pip.getByLabel('Start date',{exact:true}).fill('2027-05-29');
  await pip.getByRole('button',{name:'Next',exact:true}).tap();
  await pip.getByRole('button',{name:'2 days',exact:true}).tap();
  await pip.getByRole('button',{name:'I have a budget',exact:true}).tap();
  assert.equal(await pip.getByRole('combobox',{name:'Budget currency'}).inputValue(),'AUD');
  await pip.getByLabel('Budget currency').selectOption('JPY');
  await pip.getByRole('button',{name:'Next',exact:true}).tap();
  await pip.getByLabel('Planned amount (JPY)',{exact:true}).fill('1000');
  await pip.getByRole('button',{name:'Next',exact:true}).tap();
  await page.waitForURL('**/trip/draft/*');
  await page.getByRole('heading',{name:'Review your trip'}).waitFor();
  const modal=page.getByRole('dialog',{name:'Plan the open time'});
  await modal.waitFor();
  await modal.getByRole('button',{name:'Close Pip draft'}).tap();
  await modal.waitFor({state:'hidden'});
  const count=page.getByRole('combobox',{name:'Travelers (optional)'});
  assert.equal(await count.inputValue(),'1');
  assert.deepEqual(await count.locator('option').evaluateAll(o=>o.map(opt=>opt.value)),['1','2','3','4','5','6']);
  await count.selectOption('3');
  await page.getByText('Group budget: JPY 1000',{exact:true}).waitFor();
  await page.getByText('Estimated per person: JPY 333',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1')),null);
  await page.getByRole('button',{name:'Save dates for manual planning',exact:true}).tap();
  await page.waitForURL('**/trip/pip/*');
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1')));
  assert.equal(saved.length,1);assert.equal(saved[0].budget,1000);assert.equal(saved[0].travelerCount,3);assert.equal(ai,0);
 }finally{await browser.close();}
});
