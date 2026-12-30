const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
for(const width of [320,390,1280])test('dual-currency daily planning range persists and fits '+width,async t=>{
 const browser=await chromium.launch(process.env.WW_TEST_CHROMIUM?{executablePath:process.env.WW_TEST_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage']}:{});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},timezoneId:'Australia/Melbourne',reducedMotion:'reduce'});
 page.setDefaultTimeout(20000);
 await page.clock.setFixedTime(new Date('2027-01-19T01:00:00Z'));
 let rateCalls=0,providerCalls=0;
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin==='https://open.er-api.com'){rateCalls++;return route.fulfill({status:200,json:{result:'success',base_code:'USD',rates:{USD:1,JPY:150,AUD:1.5},time_last_update_unix:Date.UTC(2027,0,19)/1000,time_next_update_unix:Date.UTC(2027,0,20)/1000}});}
  if(url.origin!==base.origin)return route.abort();
  if(url.pathname.startsWith('/api/')){if(/travel-agent|route-estimate/.test(url.pathname))providerCalls++;return route.fulfill({status:503,json:{}});}
  return route.continue();
 });
 await page.addInitScript(()=>{
  if(sessionStorage.getItem('budget-fx-seeded'))return;
  sessionStorage.setItem('budget-fx-seeded','yes');
  const plan={destination:'Sydney, Australia',name:'JPY budget test',startDate:'2027-01-20',currency:'JPY',budget:100000,travelerCount:2,budgetAllocation:{mode:'money-saver'},budgetScope:{accommodation:'excluded',airfare:'excluded',reserve:{currency:'JPY',minor:10000}},days:[
   {id:'d1',items:[{id:'museum',title:'Australian Museum',category:'Culture',time:'10:00–11:00',estimate:null},{id:'meal',title:'Dinner',category:'Food',time:'18:00',estimate:null}]},{id:'d2',items:[{id:'site',title:'Royal Botanic Garden',category:'Outdoor',time:'10:00',estimate:null}]}]
  };
  localStorage.setItem('wander.pip.review-draft.v1.budget-fx',JSON.stringify({id:'budget-fx',kind:'chat',updated:Date.now(),persistent:true,plan}));
 });
 await page.goto(base.origin+'/trip/draft/budget-fx');
 const stops=page.getByRole('region',{name:'Review suggested stops'}),card=stops.getByRole('region',{name:'Suggested daily spending range'}).first();
 await card.getByText(/AUD/).first().waitFor();
 await card.getByText(/ExchangeRate-API/).waitFor();
 assert.match(await card.innerText(),/Budget currency\s+JPY/);assert.match(await card.innerText(),/Local currency\s+AUD/);assert.match(await card.innerText(),/Reserve excluded: JPY 5,000 ≈ AUD 50\.00/);
 assert.ok(await card.evaluate(e=>e.scrollWidth<=e.clientWidth+1));assert.equal(rateCalls,1);
 // Verify that subsequent day and nested budget section reuse the same quote.
 await stops.locator('summary').filter({hasText:'Day 2'}).click();
 await stops.getByRole('region',{name:'Suggested daily spending range'}).nth(1).getByText(/ExchangeRate-API/).waitFor();
 await page.getByText('Review category and daily budget targets',{exact:true}).click();assert.equal(rateCalls,1);
 if(process.env.WW_BUDGET_SCREENSHOTS){await card.screenshot({path:process.env.WW_BUDGET_SCREENSHOTS+'/draft-card-'+width+'.png'});}
 await page.getByLabel('Departure city',{exact:true}).fill('Tokyo, Japan');
 await page.getByRole('button',{name:'Save to My Trip',exact:true}).click();await page.waitForURL('**/trip/pip/*');
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0]);assert.equal(saved.currency,'JPY');assert.equal(saved.budget,100000);
 const schedule=page.getByRole('complementary',{name:'Day overview'});const note=schedule.getByRole('region',{name:'Suggested daily spending range'});await note.getByText(/ExchangeRate-API/).waitFor();
 assert.match(await note.innerText(),/JPY/);assert.match(await note.innerText(),/AUD/);assert.ok(await note.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
 if(process.env.WW_BUDGET_SCREENSHOTS){await schedule.screenshot({path:process.env.WW_BUDGET_SCREENSHOTS+'/my-plan-day-'+width+'.png'});}
 await page.getByRole('button',{name:'Next day',exact:true}).click();await page.getByRole('heading',{name:/Day 2/}).waitFor();await schedule.getByRole('region',{name:'Suggested daily spending range'}).getByText(/ExchangeRate-API/).waitFor();
 await page.goto(base.origin+'/trip/pip/'+saved.id+'?view=spending');
 await page.getByText('Budget guidance and targets',{exact:true}).click();
 const budget=page.getByRole('region',{name:'Structured trip budget'});await budget.getByText('Daily spending targets',{exact:true}).click();
 const savedCard=budget.getByRole('region',{name:'Suggested daily spending range'}).first();await savedCard.getByText(/ExchangeRate-API/).waitFor();
 assert.match(await savedCard.innerText(),/Budget currency\s+JPY/);assert.match(await savedCard.innerText(),/Local currency\s+AUD/);assert.ok(await savedCard.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
 if(process.env.WW_BUDGET_SCREENSHOTS){await savedCard.screenshot({path:process.env.WW_BUDGET_SCREENSHOTS+'/saved-card-'+width+'.png'});}
 assert.equal(providerCalls,0);
});
