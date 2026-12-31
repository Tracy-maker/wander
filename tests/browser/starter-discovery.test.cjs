const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');
const key='wander.pip.itineraries.v1';
const place=(id,name,latitude,longitude,source='OpenStreetMap via Photon')=>({id,name,latitude,longitude,source,address:'Fixture address'});
async function browserPage(t) {
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});
 page.setDefaultTimeout(8000);
 await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
 return page;
}
async function openFromMyTrip(page) {
 await page.goto(base+'/trip');
 await page.getByRole('main').getByRole('link',{name:'Make a trip',exact:true}).click();
 await page.waitForURL('**/trip#trip-starter');
 return page.getByRole('form',{name:'Create a starter itinerary'});
}
const review=async(form)=>{await form.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');await form.getByRole('button',{name:'Review trip',exact:true}).click();};
const find=async(form)=>{const button=form.getByRole('button',{name:'Find nearby places',exact:true});if(!await button.isVisible())await form.getByText('Add places or draft with Pip',{exact:true}).click();await button.click();};

test('no favorites: discover pinned and attributed attractions only, then save only the chosen stop and day',async t=>{
 const page=await browserPage(t),queries=[];
 await page.route('**/api/discover?*',async route=>{
  const query=new URL(route.request().url()).searchParams;queries.push(query);
  await route.fulfill({json:{places:[
   place('one','Test Kyoto garden',35.01,135.77),
   place('two','Test Kyoto hall',35.00,135.76,'Official tourism guide'),
   place('missing','Test row without map pin',null,null),
   place('far','Out-of-area Osaka row',34.69,135.50),
   place('no-source','Unattributed Kyoto row',35.01,135.70,null),
   place('three','Test Kyoto museum',35.00,135.75),
   place('four','Test Kyoto monument',35.03,135.77),
   place('five','Test Kyoto park',35.04,135.77),
  ]}});
 });
 const form=await openFromMyTrip(page);
 await form.getByLabel('Destination',{exact:true}).fill('Kyoto');
 assert.equal(queries.length,0,'typing a destination alone does not send a lookup');
 await find(form);
 const area=form.getByRole('group',{name:'Find places to visit (optional)'});
 const choice=area.getByRole('combobox',{name:'Day for Test Kyoto garden'});
 assert.equal(await choice.inputValue(),'','suggestions are not preselected');
 assert.equal(await area.getByRole('combobox').count(),4);
 await area.getByText(/Source: Official tourism guide/).waitFor();
 assert.equal(await area.getByText(/Out-of-area|without map pin|Unattributed|Test Kyoto park/).count(),0);
 assert.equal(queries.length,1);
 assert.equal(queries[0].get('city'),'Kyoto');
 assert.equal(queries[0].get('type'),'attractions');
 assert.equal(queries[0].get('radius'),'10');
 assert.ok(Math.abs(Number(queries[0].get('lat'))-35.01)<.04);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await choice.selectOption('2');
 await review(form);
 const preview=page.getByRole('region',{name:'Review your trip',exact:true});
 await preview.getByText(/Day 2 .*Test Kyoto garden/).waitFor();
 assert.equal(await preview.getByText(/museum|hall|monument/).count(),0);
 assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),null);
 await preview.getByRole('button',{name:'Save to My Trip',exact:true}).click();
 await page.waitForURL('**/trip/pip/*');
 await page.getByRole('region',{name:'Itinerary',exact:true}).getByRole('button',{name:'Edit itinerary',exact:true}).waitFor();
 const persisted=await page.evaluate(k=>JSON.parse(localStorage.getItem(k))[0],key);
 assert.equal(persisted.destination,'Kyoto, Japan');
 assert.deepEqual(persisted.days.map(day=>day.items.map(item=>item.place)),[[],[
  {id:'attraction:one',name:'Test Kyoto garden',latitude:35.01,longitude:135.77}
 ]]);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')||'{}').saved?.length??0),0,'planning does not create a favorite');
});

test('changing destination discards a late result; a provider outage does not block a blank itinerary',async t=>{
 const page=await browserPage(t);
 let started,release,ended;
 const gotTokyo=new Promise(resolve=>{started=resolve;});
 const tokyoHold=new Promise(resolve=>{release=resolve;});
 const doneTokyo=new Promise(resolve=>{ended=resolve;});
 await page.route('**/api/discover?*',async route=>{
  const city=new URL(route.request().url()).searchParams.get('city');
  if(city==='Tokyo'){
   started();await tokyoHold;
   await route.fulfill({json:{places:[place('old','Late Tokyo answer',35.68,139.69)]}}).catch(()=>{});
   ended();return;
  }
  await route.fulfill({status:503,json:{message:'Fixture outage'}});
 });
 const form=await openFromMyTrip(page),destination=form.getByLabel('Destination',{exact:true});
 await destination.fill('Tokyo');await find(form);await gotTokyo;
 await destination.fill('Kyoto');await find(form);
 await form.getByRole('status').filter({hasText:'Suggestions are temporarily unavailable'}).waitFor();
 release();await doneTokyo;
 assert.equal(await form.getByText('Late Tokyo answer',{exact:false}).count(),0);
 await review(form);
 const preview=page.getByRole('region',{name:'Review your trip',exact:true});
 await preview.getByText(/Day 1 .*Open day/).waitFor();
 await preview.getByText('Kyoto, Japan · 2 days').waitFor();
 assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),null);
 await preview.getByRole('button',{name:'Save to My Trip',exact:true}).click();
 await page.waitForURL('**/trip/pip/*');
 assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k))[0].days.flatMap(day=>day.items).length,key),0);
});

test('an unfamiliar or ambiguous destination requires a city chosen by the traveler before searching for places',async t=>{
 const page=await browserPage(t),queries=[];
 await page.route('https://geocoding-api.open-meteo.com/v1/search?*',route=>route.fulfill({json:{results:[
  {name:'Springfield',admin1:'Illinois',country:'United States',country_code:'US',latitude:39.8,longitude:-89.65,timezone:'America/Chicago'},
  {name:'Springfield',admin1:'Massachusetts',country:'United States',country_code:'US',latitude:42.10,longitude:-72.59,timezone:'America/New_York'}
 ]}}));
 await page.route('**/api/discover?*',route=>{
  queries.push(new URL(route.request().url()).searchParams);
  return route.fulfill({json:{places:[place('mass','Test Springfield attraction',42.101,-72.590)]}});
 });
 const form=await openFromMyTrip(page),destination=form.getByLabel('Destination',{exact:true});
 await destination.fill('Springfield');await find(form);
 const area=form.getByRole('group',{name:'Find places to visit (optional)'});
 await area.getByText('Choose the city you mean:').waitFor();
 assert.equal(queries.length,0);
 await area.getByRole('button',{name:'Springfield, Massachusetts, United States',exact:true}).click();
 assert.equal(await destination.inputValue(),'Springfield, Massachusetts, United States');
 await area.getByRole('combobox',{name:'Day for Test Springfield attraction'}).waitFor();
 assert.equal(queries.length,1);
 assert.equal(Number(queries[0].get('lat')),42.10);
 assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),null);
});
