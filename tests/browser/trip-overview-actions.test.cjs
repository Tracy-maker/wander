const {revealReceiptDetails}=require('./receipt-details.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');
const key='wanderwhiz.trip.v1';
const seed=async(page,withFavorites=false)=>page.addInitScript(({key,withFavorites})=>{
 if(localStorage.getItem(key))return;
 localStorage.setItem(key,JSON.stringify({currency:'AUD',currencyManual:true,budgets:{AUD:20000},saved:withFavorites?[
  {id:'museum',kind:'attraction',name:'Ottawa gallery',latitude:45.423,longitude:-75.693},
  {id:'food',kind:'food',name:'Ottawa café',city:{name:'Ottawa',country:'CA'}},
  {id:'local',kind:'food',name:'Melbourne lunch',address:'Flinders Street, Melbourne, Australia'},
  {id:'legacy',kind:'event',name:'Old favorite, no city'},
 ]:[]}));
},{key,withFavorites});

test('My Trip opens Plans by default and keeps plans, favorites and money independently accessible on a phone',async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
 const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 p.setDefaultTimeout(8000);await seed(p,true);
 let agentRequests=0;
 await p.route('**/api/travel-agent',r=>{agentRequests++;return r.fulfill({status:503,json:{answer:'Not used by these controls.'}});});
 await p.goto(base+'/trip');
 const nav=p.getByRole('navigation',{name:'My Trip sections'});
 await nav.waitFor();
 const plans=nav.getByRole('link',{name:'My Journeys',exact:true}),favoriteTab=p.getByRole('navigation',{name:'My Trip sections'}).getByRole('link',{name:'My Favorites',exact:true}),spending=nav.getByRole('link',{name:'Daily Spending',exact:true});
 assert.deepEqual(await nav.getByRole('link').allTextContents(),['My Journeys','My Favorites','Daily Spending','My Account / Sync']);
 assert.equal(await plans.getAttribute('aria-current'),'page');
 const starters=p.getByRole('region',{name:'Ways to plan your trip'});
 await starters.waitFor();
 assert.equal(await p.getByRole('link',{name:'Make a trip',exact:true}).count(),1);
 assert.equal(await p.getByRole('form',{name:'Create a starter itinerary'}).count(),0);
 assert.equal(await p.getByRole('region',{name:'Saved places'}).count(),0);
 assert.equal(await p.getByRole('region',{name:'Daily log'}).count(),0);
 await favoriteTab.focus();await p.keyboard.press('Enter');
 await p.waitForURL('**/trip#trip-favorites');
 assert.equal(await favoriteTab.getAttribute('aria-current'),'page');
 assert.equal(await plans.getAttribute('aria-current'),null);
 assert.equal(await starters.count(),0);
 assert.equal(await p.getByRole('region',{name:'Daily log'}).count(),0);
 const favorites=p.getByRole('region',{name:'Saved places'}),ottawa=favorites.getByRole('region',{name:'Canada',exact:true}).getByRole('region',{name:'Ottawa',exact:true});
 await ottawa.getByRole('heading',{name:'Ottawa gallery'}).waitFor();
 await ottawa.getByRole('heading',{name:'Ottawa café'}).waitFor();
 await favorites.getByRole('region',{name:'Other cities'}).getByRole('heading',{name:'Old favorite, no city'}).waitFor();
 await favorites.getByRole('combobox',{name:'Favorite city'}).selectOption({label:'Ottawa'});
 await favorites.getByRole('combobox',{name:'Favorite type'}).selectOption('food');
 assert.deepEqual(await favorites.locator('article h5').allTextContents(),['Ottawa café']);
 await favorites.getByRole('combobox',{name:'Favorite type'}).selectOption('all');
 await favorites.getByRole('combobox',{name:'Favorite city'}).selectOption('all');
 await favorites.getByRole('heading',{name:'Old favorite, no city'}).waitFor();
 await plans.click();
 await starters.getByRole('link',{name:'Make a trip',exact:true}).click();
 const form=p.getByRole('form',{name:'Create a starter itinerary'});
 await form.getByLabel('Destination',{exact:true}).fill('new york');
 await starters.getByRole('button',{name:'Ask Pip to plan',exact:true}).click();
 const pip=p.getByRole('complementary',{name:'Pip travel assistant'});
 await pip.getByRole('heading',{name:'Where are you leaving from?',exact:true}).waitFor();
 assert.equal(await pip.getByRole('textbox',{name:'Ask Pip',exact:true}).count(),0);
 await pip.getByRole('button',{name:'Open chat while planning',exact:true}).click();
 await pip.getByRole('textbox',{name:'Ask Pip',exact:true}).waitFor();
 await pip.getByRole('button',{name:'Minimise Pip'}).click();
 await spending.click();
 await p.waitForURL('**/trip#trip-spending');
 assert.equal(await spending.getAttribute('aria-current'),'page');
 assert.equal(await starters.count(),0);
 assert.equal(await favorites.count(),0);
 await p.getByRole('link',{name:'Log an expense',exact:true}).click();
 await p.waitForURL('**/trip#trip-log');
 await p.getByRole('form',{name:'Log an expense'}).waitFor();
 await p.goBack();await p.waitForURL('**/trip#trip-spending');
 await p.goBack();await p.waitForURL('**/trip#trip-starter');
 assert.equal(await form.getByLabel('Destination',{exact:true}).inputValue(),'New York');
 await p.goForward();await p.waitForURL('**/trip#trip-spending');
 assert.equal(await spending.getAttribute('aria-current'),'page');
 await p.goto(base+'/trip#trip-favorites');await favorites.getByRole('heading',{name:'Ottawa gallery'}).waitFor();
 assert.equal(await favoriteTab.getAttribute('aria-current'),'page');
 assert.equal(await plans.getAttribute('aria-current'),null);
 assert.equal(await starters.count(),0);
 assert.equal(agentRequests,0);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
});

test('a dated spending link preselects calendar and log form without creating a plan or purchase',async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
 const p=await b.newPage({viewport:{width:1280,height:900}});
 p.setDefaultTimeout(8000);await seed(p);
 await p.clock.setFixedTime(new Date('2030-02-16T12:00:00Z'));
 const day='2030-02-14';
 await p.goto(base+'/trip?spendingDate='+day+'#trip-spending');
 const nav=p.getByRole('navigation',{name:'My Trip sections'});
 await nav.waitFor();
 assert.equal(await nav.getByRole('link',{name:'Daily Spending',exact:true}).getAttribute('aria-current'),'page');
 assert.equal(await p.getByRole('region',{name:'Ways to plan your trip'}).count(),0);
 assert.equal(await p.getByRole('region',{name:'Saved places'}).count(),0);
 const budget=p.getByRole('region',{name:'Daily log'}),calendar=p.getByRole('region',{name:'Monthly spending calendar'});
 const selected=calendar.getByRole('button',{name:'Spending on '+day,exact:true});
 await selected.waitFor();assert.equal(await selected.getAttribute('aria-pressed'),'true');
 const form=p.getByRole('form',{name:'Log an expense'});
 assert.equal(await budget.getByLabel('Log date',{exact:true}).inputValue(),day);
 assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).expenses?.length??0,key),0);
 assert.equal(await p.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1')),null);
 await revealReceiptDetails(form);await form.getByLabel('Purchase name',{exact:true}).fill('Trail shoes');
 await form.getByLabel('Expense category',{exact:true}).selectOption('Other');
 await form.getByLabel('Expense amount',{exact:true}).fill('60');
 await form.getByRole('button',{name:'Add expense',exact:true}).click();
 const totals=p.getByRole('region',{name:'Spending totals',exact:true});
 const remaining=totals.locator('div[data-over-limit]').filter({hasText:'Remaining Budget'});
 await remaining.getByText(/140\.00/).waitFor();
 assert.equal(await calendar.getByText('Remaining Budget',{exact:true}).count(),0);
 assert.equal(await remaining.count(),1);
 const edit=calendar.getByRole('button',{name:'Edit expense Trail shoes',exact:true});
 await edit.waitFor();
 assert.equal(await selected.locator('.ww-calendar-number').textContent(),'14');
 assert.equal(await selected.locator('.ww-calendar-icons [title="Other"]').count(),1);
 assert.equal(await selected.locator('.ww-calendar-amount').count(),0);
 assert.doesNotMatch(await selected.innerText(),/AUD|60\.00/);
 await calendar.locator('.ww-calendar-detail .ww-calendar-amount').filter({hasText:/60\.00.*AUD/}).waitFor();
 await p.setViewportSize({width:390,height:844});
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert.equal(await selected.locator('.ww-calendar-amount').count(),0);
 const old=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).expenses[0],key);
 await edit.click();
 const editor=calendar.getByRole('form',{name:'Edit expense'});
 await editor.getByLabel('Expense name',{exact:true}).fill('Waterproof trail shoes');
 await editor.getByRole('button',{name:'Save changes'}).click();
 await calendar.getByRole('button',{name:'Edit expense Waterproof trail shoes',exact:true}).waitFor();
 const saved=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).expenses[0],key);
 assert.deepEqual(saved,{...old,name:'Waterproof trail shoes'});
 assert.equal(saved.day,day);assert.equal(saved.currency,'AUD');assert.equal(saved.amount,6000);
 assert.equal(await p.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1')),null);
 await p.goto(base+'/trip?spendingDate=2030-02-31#trip-spending');
 assert.notEqual(await budget.getByLabel('Log date',{exact:true}).inputValue(),'2030-02-31');
});

test('first-time and returning planners can move between journeys without replacing old trips',async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
 const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 p.setDefaultTimeout(8000);await seed(p,true);
 // This is a journey navigation/data-integrity test. It must not depend on
 // today's live weather (snow can intentionally open a modal). Severe/snow
 // modal behavior has its own deterministic trip-adverse-weather tests.
 await p.clock.setFixedTime(new Date('2026-12-24T03:00:00Z'));
 await p.route('https://api.open-meteo.com/v1/forecast?*',r=>r.fulfill({json:{
  timezone:'Asia/Tokyo',current:{time:'2026-12-24T12:00',temperature_2m:12,weather_code:2},
  daily:{time:['2026-12-24','2026-12-25','2026-12-26','2026-12-27','2026-12-28'],weather_code:[2,2,2,2,2],temperature_2m_max:[12,12,12,12,12]}
 }}));
 await p.goto(base+'/trip');
 await p.getByRole('heading',{name:'Plan your first trip',exact:true}).waitFor();
 await p.getByRole('link',{name:'My Favorites',exact:true}).click();
 await p.getByRole('region',{name:'Saved places'}).getByRole('heading',{name:'Ottawa café',exact:true}).waitFor();
 await p.getByRole('link',{name:'Daily Spending',exact:true}).click();
 await p.getByRole('link',{name:'Log an expense',exact:true}).click();
 const entry=p.getByRole('form',{name:'Log an expense',exact:true});
 await revealReceiptDetails(entry);await entry.getByLabel('Purchase name',{exact:true}).fill('A coffee');
 await entry.getByLabel('Expense amount',{exact:true}).fill('6');
 await entry.getByRole('button',{name:'Add expense',exact:true}).click();
 await p.getByRole('button',{name:'Edit expense A coffee',exact:true}).waitFor();
 const tripKey='wander.pip.itineraries.v1';
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),tripKey),null);
 await p.getByRole('link',{name:'My Journeys',exact:true}).click();
 await p.getByRole('link',{name:'Make a trip',exact:true}).click();
 const form=p.getByRole('form',{name:'Create a starter itinerary',exact:true});
 await form.getByText('Optional trip details',{exact:true}).click();
 await form.getByLabel('Departure city',{exact:true}).fill('ho chi minh city, vietnam');
 await form.getByLabel('Destination',{exact:true}).fill('tokyo');
 assert.equal(await form.getByLabel('Plan currency',{exact:true}).count(),0);
 if(!await form.getByLabel('Departure city',{exact:true}).inputValue())await form.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 await p.getByRole('button',{name:'Save to My Trip',exact:true}).click();
 await p.waitForURL('**/trip/pip/*');
 const firstUrl=p.url();
 await p.getByText('From: Ho Chi Minh City, Vietnam',{exact:true}).waitFor();
 const savedNotice=p.getByRole('status').filter({hasText:'Trip saved'});
 await savedNotice.getByText('Trip saved',{exact:true}).waitFor();
 const backToTrips=p.getByRole('link',{name:'Go to My Trip',exact:true});
 assert.equal(await backToTrips.getAttribute('href'),'/trip#trip-plans');
 await p.emulateMedia({reducedMotion:'reduce'});
 assert.equal(await p.locator('.ww-trip-saved-icon').evaluate(el=>getComputedStyle(el).animationName),'none');
 await p.getByRole('button',{name:'Next day',exact:true}).click();
 await p.getByRole('heading',{name:/Day 2 ·/}).waitFor();
 await p.reload();
 await p.getByRole('heading',{name:/Day 2 ·/}).waitFor();
 await p.evaluate(k=>{
  const current=JSON.parse(localStorage.getItem(k));
  localStorage.setItem(k,JSON.stringify([...current,...['Melbourne','Paris'].map(city=>({id:'legacy-'+city,destination:city,budget:400,currency:'AUD',startDate:'2024-01-01',days:[{items:[]}]}))]));
  localStorage.setItem('wander.trip.lifecycle.v1.legacy-Paris',JSON.stringify({stage:'finished',finishedOn:'2024-01-01',report:{from:'2024-01-01',to:'2024-01-01',days:1,planned:0,unconfirmed:0}}));
 },tripKey);
 await p.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Settings',exact:true}).click();
 const newTrip=p.getByRole('group',{name:'Start a separate trip',exact:true}).getByRole('link',{name:'Make a trip',exact:true});
 await newTrip.click();
 await form.getByRole('link',{name:'Cancel',exact:true}).click();
 await p.waitForURL(firstUrl);
 await p.getByRole('heading',{name:/Day 2 ·/}).waitFor();
 await p.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Settings',exact:true}).click();
 await newTrip.click();
 await form.getByLabel('Destination',{exact:true}).fill('Seoul');
 const previous=await p.evaluate(k=>JSON.parse(localStorage.getItem(k))[0],tripKey);
 assert.equal(previous.days.length,2);
 const nextDate=new Date(Date.parse(previous.startDate)+2*86400000).toISOString().slice(0,10);
 await form.getByRole('button',{name:'Arrive the next day'}).click();
 await form.getByRole('button',{name:'Use arrival date'}).click();
 assert.equal(await form.getByLabel('Start date',{exact:true}).inputValue(),nextDate);
 await form.getByLabel('Arrival day',{exact:true}).selectOption('open');
 if(!await form.getByLabel('Departure city',{exact:true}).inputValue())await form.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 await p.getByRole('button',{name:'Save to My Trip',exact:true}).click();
 await p.waitForURL(url=>url.pathname.startsWith('/trip/pip/')&&url.href!==firstUrl);
 const records=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),tripKey);
 assert.deepEqual(records.map(r=>r.destination),['Seoul, South Korea','Tokyo, Japan','Melbourne','Paris']);
 assert.equal(records[0].startDate,nextDate);assert.deepEqual(records[1],previous);
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('wander.trip.lifecycle.v1.legacy-Paris')).stage),'finished');
 assert.equal(records[0].budget,0);assert.equal(records[1].budget,0);assert.equal(records[0].currency,'KRW');assert.equal(records[1].currency,'JPY');
 await p.getByRole('link',{name:/All trips/}).click();
 await p.getByRole('region',{name:'Saved itineraries'}).getByRole('link',{name:/^Tokyo, Japan ·/}).click();
 await p.waitForURL(firstUrl);
 await p.getByRole('heading',{name:/Day 2 ·/}).waitFor();
});


test('Guided trip review works without a model, permits a free trip and saves only on confirmation',async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
 const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 p.setDefaultTimeout(8000);await seed(p);
 let requests=0;
 await p.route('**/api/travel-agent',route=>{requests++;return route.abort();});
 await p.goto(base+'/trip#trip-starter');
 const form=p.getByRole('form',{name:'Create a starter itinerary'});
 await form.getByLabel('Destination',{exact:true}).fill('Melbourne, Australia');
 await form.getByLabel('Days',{exact:true}).fill('3');
 await form.getByText('Optional trip details',{exact:true}).click();
 await form.getByRole('combobox',{name:'Budget choice'}).selectOption('free');
 assert.equal(await form.getByLabel('Budget currency').count(),0);
 if(!await form.getByLabel('Departure city',{exact:true}).inputValue())await form.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 const review=p.getByRole('region',{name:'Review your trip'});
 await review.getByText('Budget: Free / no spending planned',{exact:true}).waitFor();
 assert.equal(await review.getByRole('listitem').count(),3);
 const tripKey='wander.pip.itineraries.v1';
 assert.equal(await p.evaluate(key=>JSON.parse(localStorage.getItem(key)||'[]').length,tripKey),0);
 await review.getByRole('button',{name:'Save to My Trip',exact:true}).click();
 await p.waitForURL('**/trip/pip/*');
 const plans=await p.evaluate(key=>JSON.parse(localStorage.getItem(key)||'[]'),tripKey);
 assert.equal(plans.length,1);assert.equal(plans[0].budget,0);assert.equal(plans[0].days.length,3);
 assert.equal(requests,0);
});


for(const width of [390,1280])test('Fieldnotes leads with a featured journey, readable history and a normal-sized Open plan action at '+width,async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
  const p=await b.newPage({viewport:{width,height:820}});
  await p.addInitScript(()=>localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'layout-osaka',destination:'Osaka',name:'Osaka adventure',currency:'JPY',budget:0,startDate:'2028-04-12',days:[{items:[]}]}])));
  await p.goto(base+'/trip');
  const title=p.getByRole('heading',{name:'Osaka adventure',exact:true});
  await title.waitFor();
  const values=await p.evaluate(()=>{
   const css=(s)=>getComputedStyle(document.querySelector(s));
   return {title:css('.ww-saved-trip h3').fontSize,history:css('.ww-trip-history-insights summary').fontSize,
    action:parseFloat(css('.ww-saved-trip-open').fontSize),
    actionHeight:document.querySelector('.ww-saved-trip-open').getBoundingClientRect().height,
    cardInset:css('.ww-saved-trip').paddingInlineStart,historyInset:css('.ww-trip-history-insights').paddingInlineStart,
    overflow:document.documentElement.scrollWidth>innerWidth};
  });
  assert.ok(parseFloat(values.title)>parseFloat(values.history),'featured journey has a deliberate editorial title hierarchy');assert.ok(parseFloat(values.cardInset)>=parseFloat(values.historyInset));
  assert.ok(values.action<parseFloat(values.title));assert.ok(values.actionHeight>=44);assert.equal(values.overflow,false);
  await p.close();
});


test('Custom dates save a five-month trip and open later calendar months on a phone',async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
 const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 p.setDefaultTimeout(8000);await seed(p);
 await p.goto(base+'/trip#trip-starter');
 const form=p.getByRole('form',{name:'Create a starter itinerary'});
 await form.getByLabel('Destination',{exact:true}).fill('Dalian');
 await form.getByLabel('Start date',{exact:true}).fill('2027-01-10');
 await form.getByRole('button',{name:'Custom dates',exact:true}).click();
 await form.getByLabel('End date',{exact:true}).fill('2027-06-10');
 await form.getByText(/152 days/).waitFor();
 if(!await form.getByLabel('Departure city',{exact:true}).inputValue())await form.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 const review=p.getByRole('region',{name:'Review your trip'});
 await review.getByText('2027-01-10 to 2027-06-10',{exact:true}).waitFor();
 assert.equal(await review.getByRole('listitem').count(),7);
 await review.getByRole('button',{name:'Save to My Trip',exact:true}).click();
 await p.waitForURL('**/trip/pip/*');
 await p.reload();
 await p.getByText('Choose from calendar',{exact:true}).click();
 const months=p.getByRole('combobox',{name:'Calendar month',exact:true});
 await months.selectOption('2027-06');
 await p.getByRole('heading',{name:'June 2027',exact:true}).waitFor();
 await p.getByRole('button',{name:'10 Day 152',exact:true}).click();
 await p.getByRole('heading',{name:'Day 152 · 2027-06-10',exact:true}).waitFor();
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
});
