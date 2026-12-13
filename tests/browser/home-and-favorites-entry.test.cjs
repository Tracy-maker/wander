const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');
const tripKey='wander.pip.itineraries.v1',favoritesKey='wanderwhiz.trip.v1';
async function openLocal(t,viewport){
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport});
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==new URL(base).origin)return route.abort();
  if(url.pathname==='/api/trip-location')return route.fulfill({json:{currency:'AUD'}});
  return route.continue();
 });
 page.setDefaultTimeout(8000);
 return page;
}

test('home guides a first trip, then returns directly to a single saved itinerary or to the trip list',async t=>{
 const page=await openLocal(t,{width:320,height:790});
 const main=page.getByRole('main');
 await page.goto(base);
 const start=main.getByRole('link',{name:'Make a trip',exact:true});
 assert.equal(await start.count(),1);
 assert.equal(await main.getByRole('link',{name:'Quick start guide',exact:true}).getAttribute('href'),'/help');
 assert.equal(await main.getByRole('link',{name:'Start exploring',exact:true}).getAttribute('href'),'/attractions');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await start.focus();await page.keyboard.press('Enter');
 await page.waitForURL('**/trip#trip-starter');
 const form=page.getByRole('form',{name:'Create a starter itinerary'});
 await form.getByLabel('Destination',{exact:true}).fill('Kyoto');
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 assert.equal(await page.evaluate(key=>localStorage.getItem(key),tripKey),null);
 await page.getByRole('button',{name:'Save to My Trip',exact:true}).click();
 await page.waitForURL('**/trip/pip/*');
 const single=new URL(page.url()).pathname;
 await page.goto(base);
 const resume=main.getByRole('link',{name:'Open my saved trip',exact:true});
 assert.equal(await resume.getAttribute('href'),single);
 assert.equal(await start.count(),0);
 assert.equal(await main.getByText('Kyoto adventure',{exact:true}).count(),0,'home does not expose private trip names');
 await resume.click();await page.waitForURL('**'+single);
 await page.goto(base);
 await page.evaluate(key=>{
  const plans=JSON.parse(localStorage.getItem(key));
  localStorage.setItem(key,JSON.stringify([...plans,{...plans[0],id:'qa-second-plan',name:'Second plan'}]));
  window.dispatchEvent(new Event('wander:itineraries-changed'));
 },tripKey);
 const all=main.getByRole('link',{name:'Open my trips',exact:true});
 await all.waitFor();
 assert.equal(await resume.count(),0);
 await all.click();
 await page.waitForURL('**/trip');
 await page.getByRole('region',{name:'Saved itineraries'}).getByRole('heading',{name:'Second plan'}).waitFor();
});

test('Plan from Favorites stays in the chosen city and country and only adds places explicitly reviewed',async t=>{
 const page=await openLocal(t,{width:390,height:844});
 await page.addInitScript(key=>{
  if(localStorage.getItem(key))return;
  localStorage.setItem(key,JSON.stringify({currency:'AUD',currencyManual:true,saved:[
   {id:'canada',name:'Riverwalk Ontario',kind:'attraction',city:{name:'Riverside',country:'CA'},latitude:43.61,longitude:-79.38},
   {id:'us',name:'Riverwalk California',kind:'attraction',city:{name:'Riverside',country:'US'},latitude:33.98,longitude:-117.37},
   {id:'pinless',name:'Ontario café without pin',kind:'food',city:{name:'Riverside',country:'CA'}},
   {id:'event',name:'Ontario concert on one date',kind:'event',city:{name:'Riverside',country:'CA'},latitude:43.62,longitude:-79.39,start:'2030-02-03',listedDates:['2030-02-03']},
   {id:'other',name:'Older item with no city',kind:'attraction'},
   {id:'known',name:'Quiet Kyoto Garden',kind:'attraction',city:{name:'Kyoto',country:'JP'},latitude:35.02,longitude:135.77},
   {id:'wrong-pin',name:'Wrongly labelled Kyoto pin',kind:'attraction',city:{name:'Kyoto',country:'JP'},latitude:34.69,longitude:135.50}
  ]}));
 },favoritesKey);
 await page.goto(base+'/trip#trip-favorites');
 const favorites=page.getByRole('region',{name:'Saved places',exact:true});
 const canada=favorites.getByRole('region',{name:'Canada',exact:true});
 const canadaLink=canada.getByRole('link',{name:'Plan from Favorites in Riverside, Canada',exact:true});
 assert.equal(await canadaLink.count(),1);
 assert.equal(await favorites.getByRole('region',{name:'United States',exact:true}).getByRole('link',{name:'Plan from Favorites in Riverside, United States',exact:true}).count(),1);
 assert.equal(await favorites.getByRole('region',{name:'Other cities',exact:true}).getByRole('link',{name:/Plan from Favorites/}).count(),0);
 await canadaLink.focus();await page.keyboard.press('Enter');
 await page.waitForURL('**/trip#trip-starter');
 const form=page.getByRole('form',{name:'Create a starter itinerary'});
 const destination=form.getByLabel('Destination',{exact:true});
 assert.equal(await destination.inputValue(),'Riverside, Canada');
 const day=form.getByRole('combobox',{name:'Day for Riverwalk Ontario',exact:true});
 assert.equal(await day.inputValue(),'');
 assert.equal(await form.getByRole('combobox',{name:/California|café|concert/}).count(),0);
 await form.getByRole('link',{name:'Cancel',exact:true}).click();
 await page.waitForURL('**/trip#trip-favorites');
 assert.equal(await favorites.evaluate(el=>el===document.activeElement),true);
 assert.equal(await page.evaluate(key=>localStorage.getItem(key),tripKey),null);
 const kyotoLink=favorites.getByRole('link',{name:'Plan from Favorites in Kyoto, Japan',exact:true});
 await kyotoLink.click();
 assert.equal(await destination.inputValue(),'Kyoto, Japan');
 assert.equal(await form.getByRole('combobox',{name:'Day for Wrongly labelled Kyoto pin',exact:true}).count(),0);
 await form.getByRole('link',{name:'Cancel',exact:true}).click();
 await canadaLink.click();
 await day.selectOption('1');
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 await page.getByText(/Day 1 · .*Riverwalk Ontario/).waitFor();
 assert.equal(await page.evaluate(key=>localStorage.getItem(key),tripKey),null);
 await page.getByRole('button',{name:'Save to My Trip',exact:true}).click();
 await page.waitForURL('**/trip/pip/*');
 const plan=await page.evaluate(key=>JSON.parse(localStorage.getItem(key))[0],tripKey);
 assert.equal(plan.destination,'Riverside, Canada');
 assert.equal(plan.currency,'CAD');
 assert.deepEqual(plan.days.map(day=>day.items.map(item=>item.place?.id)),[['canada'],[]]);
 assert.equal((await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).saved,favoritesKey)).length,7);
});

test('optional route suggestion orders only the selected favorites and only within their chosen day',async t=>{
 const page=await openLocal(t,{width:1280,height:900});
 await page.addInitScript(key=>{
  if(localStorage.getItem(key))return;
  const saved=[['first','A Garden',43.61,-79.38],['far','B Museum',43.67,-79.37],
   ['near','C Gallery',43.612,-79.382],['other-day','D Park',43.62,-79.37],['not-chosen','E Cafe',43.611,-79.38]]
   .map(([id,name,latitude,longitude])=>({id,name,latitude,longitude,kind:'attraction',city:{name:'Riverside',country:'CA'}}));
  localStorage.setItem(key,JSON.stringify({currency:'AUD',currencyManual:true,saved}));
 },favoritesKey);
 await page.goto(base+'/trip#trip-favorites');
 await page.getByRole('link',{name:'Plan from Favorites in Riverside, Canada',exact:true}).click();
 const form=page.getByRole('form',{name:'Create a starter itinerary'});
 for(const name of ['A Garden','B Museum','C Gallery'])await form.getByRole('combobox',{name:'Day for '+name,exact:true}).selectOption('1');
 await form.getByRole('combobox',{name:'Day for D Park',exact:true}).selectOption('2');
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 await page.getByText(/Day 1 · .*A Garden, B Museum, C Gallery/).waitFor();
 await page.getByRole('button',{name:'Suggest a closer stop order'}).click();
 await page.getByText(/Day 1 · .*A Garden, C Gallery, B Museum/).waitFor();
 await page.getByText(/Day 2 · .*D Park/).waitFor();
 assert.equal(await page.evaluate(key=>localStorage.getItem(key),tripKey),null);
 await page.getByRole('button',{name:'Save to My Trip',exact:true}).click();
 await page.waitForURL('**/trip/pip/*');
 const plan=await page.evaluate(key=>JSON.parse(localStorage.getItem(key))[0],tripKey);
 assert.deepEqual(plan.days.map(day=>day.items.map(item=>item.place.id)),[['first','near','far'],['other-day']]);
});

test('suggested days group only explicitly picked Favorites and honor a fixed day',async t=>{
 const page=await openLocal(t,{width:390,height:844});
 await page.addInitScript(key=>{
  const saved=[['a','A Garden',43.61],['b','B Park',43.62],['c','C Museum',43.65],['d','D Quiet Place',43.63]]
   .map(([id,name,latitude])=>({id,name,latitude,longitude:-79.38,kind:'attraction',city:{name:'Riverside',country:'CA'}}));
  localStorage.setItem(key,JSON.stringify({currency:'CAD',currencyManual:true,saved}));
 },favoritesKey);
 await page.goto(base+'/trip#trip-favorites');
 await page.getByRole('link',{name:'Plan from Favorites in Riverside, Canada',exact:true}).click();
 const form=page.getByRole('form',{name:'Create a starter itinerary'});
 await form.getByRole('combobox',{name:'Day for A Garden'}).selectOption('auto');
 await form.getByRole('combobox',{name:'Day for B Park'}).selectOption('auto');
 await form.getByRole('combobox',{name:'Day for C Museum'}).selectOption('2');
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 const review=page.getByRole('region',{name:'Review your trip'});
 await review.getByText(/Day 1 · .*A Garden, B Park/).waitFor();
 await review.getByText(/Day 2 · .*C Museum/).waitFor();
 assert.equal(await review.getByText(/D Quiet Place/).count(),0);
 assert.equal(await page.evaluate(key=>localStorage.getItem(key),tripKey),null);
});
