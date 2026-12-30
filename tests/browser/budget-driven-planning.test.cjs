const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
for(const width of [390,1280])test('budget-driven review, saved scope, full-day forecast and read-only What If at '+width,async t=>{
 const browser=await chromium.launch(process.env.WW_TEST_CHROMIUM?{executablePath:process.env.WW_TEST_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage']}:{});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},timezoneId:'Australia/Melbourne',reducedMotion:'reduce'});
 page.setDefaultTimeout(20000);
 await page.clock.setFixedTime(new Date('2027-01-19T01:00:00Z'));
 let providerCalls=0;
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());if(url.origin!==base.origin)return route.abort();
  if(url.pathname.startsWith('/api/')){if(/travel-agent|route-estimate/.test(url.pathname))providerCalls++;return route.fulfill({status:503,json:{}});}
  return route.continue();
 });
 await page.addInitScript(()=>{
  if(sessionStorage.getItem('budget-driven-seeded'))return;
  sessionStorage.setItem('budget-driven-seeded','yes');
  const plan={destination:'Sydney, Australia',name:'Budget test',startDate:'2027-01-20',currency:'AUD',budget:500,travelerCount:2,budgetAllocation:{mode:'money-saver'},budgetScope:{mustDo:['Museum'],reserve:{currency:'AUD',minor:5000}},days:[
   {id:'d1',items:[{id:'museum',title:'Museum',category:'Culture',time:'10:00–11:00',estimate:25,place:{id:'m',name:'Museum',latitude:-33.87,longitude:151.21}},
    {id:'gallery',title:'Optional gallery',category:'Sightseeing',time:'14:00–15:00',estimate:20,optionalUnpaidEstimateCurrency:'AUD',place:{id:'g',name:'Optional gallery',latitude:-33.88,longitude:151.21}},
    {id:'meal',title:'Dinner',category:'Food',time:'18:00',estimate:null}]},{id:'d2',items:[{id:'site',title:'Park',category:'Outdoor',time:'10:00',estimate:0}]}
  ]};
  localStorage.setItem('wander.pip.review-draft.v1.budget-drive',JSON.stringify({id:'budget-drive',kind:'chat',updated:Date.now(),persistent:true,plan}));
 });
 await page.goto(base.origin+'/trip/draft/budget-drive');
 const stops=page.getByRole('region',{name:'Review suggested stops'});
 await stops.getByText(/target \(includes reserve\).*45\.00 AUD known estimate/).waitFor();
 await stops.getByText(/Cumulative known estimates/).first().waitFor();
 await stops.getByText('Category and meal breakdown').first().click();
 await stops.getByText(/Meal targets \(not food prices\)/).first().waitFor();
 await stops.getByText(/Price unavailable/).waitFor();
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1')??'[]').length),0);
 await page.getByText('Edit planned budget',{exact:true}).click();
 const scope=page.getByRole('form',{name:'Budget scope'});
 await scope.getByLabel('Return airfare scope').selectOption('excluded');
 await scope.getByRole('button',{name:'Save budget scope'}).click();
 await scope.getByText(/Budget scope saved/).waitFor();
 await page.getByLabel('Departure city',{exact:true}).fill('Melbourne, Australia');
 await page.getByRole('button',{name:'Save to My Trip',exact:true}).click();
 await page.waitForURL('**/trip/pip/*');
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0]);
 assert.deepEqual(saved.budgetScope,{airfare:'excluded',reserve:{currency:'AUD',minor:5000},mustDo:['Museum']});
 await page.evaluate(({id})=>{
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',expenses:[{id:'paid',name:'Hotel deposit',day:'2027-01-19',currency:'AUD',amount:10000,category:'Accommodation',itineraryId:id}]}));
  localStorage.setItem('wander.trip.stays.v1.guest:'+id,JSON.stringify({schema:2,kind:'wanderwhiz-accommodation',tripId:id,stays:[{id:'hotel',name:'Hotel',checkIn:'2027-01-20',checkOut:'2027-01-21',point:null,estimate:{kind:'estimate',amountMinor:10000,currency:'AUD'},paymentIds:['paid']}],dayChoices:{}}));
 },{id:saved.id});
 await page.goto(base.origin+'/trip/pip/'+saved.id+'?view=spending');
 await page.getByText('Budget guidance and targets',{exact:true}).click();
 const budget=page.getByRole('region',{name:'Structured trip budget'});
 await budget.getByText(/Known planned estimates:.*145\.00 AUD/).waitFor();
 await budget.getByText('Daily spending targets',{exact:true}).click();
 await budget.getByRole('list',{name:'Daily budget allocation'}).getByText(/target \(includes reserve\).*145\.00 AUD known estimate/).waitFor();
 await budget.getByText('Budget scope and reserve',{exact:true}).click();
 const savedScope=budget.getByRole('form',{name:'Budget scope'});
 assert.equal(await savedScope.getByLabel('Return airfare scope').inputValue(),'excluded');
 await savedScope.getByLabel('Emergency reserve (AUD)').fill('60');
 await savedScope.getByRole('button',{name:'Save budget scope'}).click();
 await savedScope.getByText(/Budget scope saved/).waitFor();
 await budget.getByText(/Reserve target:.*60\.00 AUD/).waitFor();
 const before=await page.evaluate(()=>[localStorage.getItem('wander.pip.itineraries.v1'),localStorage.getItem('wanderwhiz.trip.v1')]);
 await page.goto(base.origin+'/trip/pip/'+saved.id+'?view=what-if');
 const whatIf=page.getByRole('region',{name:'What If?',exact:true});await whatIf.getByRole('button',{name:'Compare parallel journeys'}).click();
 const parallel=whatIf.getByRole('region',{name:'Parallel journey comparison'});
 await parallel.getByLabel('Savings goal (AUD)').fill('10');
 await parallel.getByText(/Whole trip known estimates:/).waitFor();
 const comparison=await parallel.getByLabel('Whole trip budget comparison').innerText();
 assert.match(comparison,/145\.00.*125\.00/s);
 assert.deepEqual(await page.evaluate(()=>[localStorage.getItem('wander.pip.itineraries.v1'),localStorage.getItem('wanderwhiz.trip.v1')]),before);
 assert.equal(providerCalls,0,'budget comparison must not automatically request route or AI');
});
