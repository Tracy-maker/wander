const {openMenu,openReview,closeReview}=require('./my-plan-navigation.cjs');
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Use a local test app only.');

for(const width of [390,1280])test('saved day review explains results without AI or writes at '+width,async t=>{
 const browser=await chromium.launch();
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
 page.setDefaultTimeout(9000);
 await page.clock.setFixedTime(new Date('2026-12-13T01:00:00Z'));
 await page.addInitScript(()=>{
  const stop=(id,title,time,category)=>({id,title,time,category,estimate:null});
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'review-fixture',name:'Trial day',
   destination:'Tokyo, Japan',source:'manual',currency:'JPY',budget:1000,startDate:'2026-12-13',
   days:[{id:'one',items:[stop('walk','Riverside walk','09:00–10:30','Outdoor'),stop('gallery','Gallery','10:00','Indoor'),stop('lunch','Lunch','Noon','Food')]},
    {id:'two',items:[stop('park','Park','09:00','Outdoor')]}]}]));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',expenses:[
   {id:'one',name:'Trial ticket',itineraryId:'review-fixture',currency:'JPY',amount:1100,day:'2026-12-13',category:'Tickets'},
   {id:'two',name:'Trial meal',itineraryId:'review-fixture',currency:'AUD',amount:2300,day:'2026-12-13',category:'Food'},
  ]}));
 });
 let forecastCalls=0,agentCalls=0,forecastUrl;
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.hostname==='api.open-meteo.com'&&u.pathname==='/v1/forecast'){
   forecastCalls++;forecastUrl=u;
   if(width===390)return route.fulfill({status:503,json:{message:'Test forecast offline'}});
   return route.fulfill({json:{timezone:'Asia/Tokyo',current:{time:'2026-12-13T09:45',temperature_2m:12},
    daily:{time:['2026-12-13','2026-12-14'],precipitation_probability_max:[75,20]}}});
  }
  if(u.origin!==new URL(base).origin)return route.abort();
  if(u.pathname==='/api/travel-agent'){agentCalls++;return route.fulfill({status:503,json:{message:'Test AI offline'}});}
  if(u.pathname.startsWith('/api/'))return route.fulfill({json:{places:[],cities:[]}});
  return route.continue();
 });
 await page.goto(base+'/trip/pip/review-fixture');
 const snapshots=()=>page.evaluate(()=>[localStorage.getItem('wander.pip.itineraries.v1'),localStorage.getItem('wanderwhiz.trip.v1')]);
 const before=await snapshots();
 await openReview(page);
 const review=page.locator('details.ww-trip-decision-review');
 const tools=page.getByRole('region',{name:'Plan tools'});
 const summary=tools.getByText('Check this day’s plan',{exact:true});
 await summary.waitFor();
 assert.ok(await page.getByRole('dialog',{name:'Review or replan this day'}).isVisible());
 assert.equal(await tools.locator('details[open]').count(),0);
 await tools.getByText('Review times, weather and trip spending.',{exact:true}).waitFor();
 await closeReview(page);await openMenu(page,'Add stop');
 const explore=page.getByRole('link',{name:'Add from Explore',exact:true});
 await explore.waitFor();
 assert.match(await explore.getAttribute('href'),/\/attractions\?/);
 await openMenu(page,'Manage dates');assert.ok(await page.getByRole('button',{name:'Add day',exact:true}).isVisible());await openReview(page);

 await review.getByText('Check this day’s plan',{exact:true}).click();
 await review.getByRole('heading',{name:/Overlapping stop times.*Confirmed issue/}).waitFor();
 await review.getByText('Riverside walk · Gallery',{exact:false}).waitFor();
 await review.getByRole('heading',{name:/Some times cannot be compared.*Not enough data/}).waitFor();
 await review.getByRole('heading',{name:/Recorded spending is over budget.*Confirmed issue/}).waitFor();
 await review.getByRole('heading',{name:/Other currencies kept separate/}).waitFor();
 await review.getByRole('heading',{name:/Weather not verified/}).waitFor();
 const dayBannerCalls=forecastCalls;
 assert.equal(dayBannerCalls,1,'a passive weather check loads the current trip city once');
 assert.equal(agentCalls,0);
 await review.getByRole('button',{name:'Check destination forecast'}).click();
 if(width===390)await review.getByText('Weather is unavailable. The rest of this review still works.').waitFor();
 else {
  await review.getByRole('heading',{name:/Precipitation may affect outdoor stops.*Potential risk/}).waitFor();
  await review.getByText(/Peak hourly chance of precipitation: 75%/).waitFor();
  await review.getByText(/not a whole-day probability or a forecast for the exact stop time/).waitFor();
 }
 assert.equal(forecastCalls,dayBannerCalls+1,'only the explicit review adds a forecast request');
 assert.ok(Math.abs(Number(forecastUrl.searchParams.get('latitude'))-35.68)<0.05);
 assert.ok(Math.abs(Number(forecastUrl.searchParams.get('longitude'))-139.6503)<0.05);
 assert.equal(forecastUrl.searchParams.has('date'),false);
 assert.equal(agentCalls,0);
 assert.deepEqual(await snapshots(),before);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 await closeReview(page);await page.getByRole('button',{name:'Next day',exact:true}).click();await openReview(page);
 await review.getByText('Check this day’s plan',{exact:true}).click();
 await review.getByRole('heading',{name:/Weather not verified/}).waitFor();
 assert.equal(await review.getByRole('heading',{name:/Precipitation may affect/}).count(),0);
 assert.equal(forecastCalls,dayBannerCalls+1,'only the explicit review adds a forecast request');
});
