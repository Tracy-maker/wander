const {installArtworkFixture}=require('./fixtures/artwork-fixture.cjs');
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
 await installArtworkFixture(page);
 page.setDefaultTimeout(8000);
 return page;
}

test('home keeps two final actions and a single introductory cover sentence, without exposing saved trip names',async t=>{
 const page=await openLocal(t,{width:320,height:790});
 const hero=page.locator('.ww-home-hero');
 await page.goto(base);
 const checkHero=async()=>{
  await hero.getByText('Find places you love and plan a trip that can change with you.',{exact:true}).waitFor();
  await page.locator('.ww-home-finale').getByRole('link',{name:'Start Exploring',exact:true}).waitFor();
  assert.equal(await hero.getByRole('link').count(),0);
  assert.deepEqual(await page.locator('.ww-home-finale').getByRole('link').allTextContents(),['Start Exploring →','User Guide']);
  assert.equal(await page.locator('.ww-home-finale').getByRole('link',{name:'Start Exploring',exact:true}).getAttribute('href'),'/attractions');
  assert.equal(await page.locator('.ww-home-finale').getByRole('link',{name:'User Guide',exact:true}).getAttribute('href'),'/help');
  await hero.getByText('Find places you love and plan a trip that can change with you.',{exact:true}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 };
 await checkHero();
 await page.evaluate(key=>{
  localStorage.setItem(key,JSON.stringify([{id:'saved-test',name:'Private sample name',destination:'Kyoto',startDate:'2026-12-27',source:'manual',currency:'JPY',budget:0,days:[{id:'day-1',items:[]}]}]));
  window.dispatchEvent(new Event('wander:itineraries-changed'));
 },tripKey);
 await page.reload();
 await checkHero();
 assert.equal(await hero.getByText('Private sample name',{exact:true}).count(),0);
 const returning=page.locator('.ww-home-trip').getByRole('link',{name:'Open My Trip',exact:true});
 assert.equal(await returning.getAttribute('href'),'/trip#trip-plans');
 assert.equal(await page.getByText('Private sample name',{exact:true}).count(),0);
 const guide=page.locator('.ww-home-finale').getByRole('link',{name:'User Guide',exact:true});
 await guide.focus();await page.keyboard.press('Enter');
 await page.waitForURL('**/help');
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
 await favorites.waitFor();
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
 if(!await form.getByLabel('Departure city',{exact:true}).inputValue())await form.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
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
 if(!await form.getByLabel('Departure city',{exact:true}).inputValue())await form.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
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
 if(!await form.getByLabel('Departure city',{exact:true}).inputValue())await form.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 const review=page.getByRole('region',{name:'Review your trip'});
 await review.getByText(/Day 1 · .*A Garden, B Park/).waitFor();
 await review.getByText(/Day 2 · .*C Museum/).waitFor();
 assert.equal(await review.getByText(/D Quiet Place/).count(),0);
 assert.equal(await page.evaluate(key=>localStorage.getItem(key),tripKey),null);
});

for(const width of [390,1440])test('home requests one small hero image at viewport '+width,async t=>{
 const page=await openLocal(t,{width,height:880});
 const isHeroAsset=url=>/\/Home(?:\.[\da-f]+)?\.(?:jpe?g|webp)(?:\?|$)/i.test(url);
 const requests=[];
 page.on('request',request=>{if(isHeroAsset(request.url()))requests.push(request.url());});
 const responsePromise=page.waitForResponse(response=>isHeroAsset(response.url()));
 await page.goto(base,{waitUntil:'load'});
 const hero=page.locator('.ww-home-hero');
 const art=hero.locator('img.ww-home-hero-art');
 const response=await responsePromise;
 assert.ok(response.ok(),'homepage hero was served successfully');
 assert.match(response.url(),/\.webp(?:\?|$)/);
 await art.evaluate(image=>image.decode());
 assert.ok(await art.evaluate(image=>image.complete&&image.naturalWidth>0),'homepage hero actually decoded');
 assert.equal(requests.length,1);
 const bytes=(await response.body()).length;
 assert.ok(bytes>0&&bytes<350000,'homepage hero fits the asset budget');
 assert.equal(await hero.getByRole('link').count(),0);
 assert.equal(await page.locator('.ww-home-finale').getByRole('link').count(),2);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

for(const width of [390,1280])test('My Trip is the main home feature and User Guide explains the workflow at '+width,async t=>{
 const page=await openLocal(t,{width,height:900});
 await page.goto(base);
 const hero=page.locator('.ww-home-hero'),feature=page.getByRole('region',{name:'Plan your trip.'});
 await hero.waitFor(); await feature.waitFor();
 assert.equal(await hero.getByRole('link').count(),0);
 assert.equal(await page.locator('.ww-home-finale').getByRole('link').count(),2);
 assert.equal(await hero.getByText('My Trip',{exact:true}).count(),0);
 assert.equal(await hero.evaluate(el=>el.nextElementSibling?.className),'ww-home-trip');
 const steps=feature.getByRole('listitem');
 assert.equal(await steps.count(),4);
 await steps.nth(0).getByText(/Save places/).waitFor();
 await steps.nth(1).getByText(/Plan each day/).waitFor();
 await steps.nth(2).getByText("Try What If",{exact:true}).waitFor();
 await steps.nth(3).getByText(/Track your trip/).waitFor();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await feature.getByRole('link',{name:'See the sample plan',exact:true}).click();
 await page.waitForURL('**/trip/pip/preview');
 await page.getByText(/Sample data only. Edits are not saved./).waitFor();
 assert.equal(await page.evaluate(key=>localStorage.getItem(key),tripKey),null);
 await page.goBack();
 await feature.getByRole('link',{name:'See What If',exact:true}).click();
 await page.getByRole('heading',{name:'Try a different plan without losing the original'}).waitFor();
 const adaptiveGuide=page.getByRole('region',{name:'Choose what you want to change'});
 await adaptiveGuide.waitFor();
 const scenarios=adaptiveGuide.getByRole('group',{name:'Choose a scenario example'});
 const names=['Bad weather','Sleep more','Walk less','Spend less','Less time','Skip a stop'];
 assert.deepEqual(await scenarios.getByRole('button').allTextContents(),names);
 for(const [index,name] of names.entries()){
  await scenarios.getByRole('button',{name,exact:true}).click();
  await adaptiveGuide.getByRole('heading',{name,exact:true}).waitFor();
  assert.equal(await adaptiveGuide.locator('#ww-whatif-guide-page').count(),1);
  assert.equal(await scenarios.locator('button[aria-pressed=true]').count(),1);
  assert.equal(await adaptiveGuide.getByRole('list',{name:'How to use this scenario'}).locator('li').count(),3);
  await adaptiveGuide.getByText('Scenario '+(index+1)+' of 6',{exact:true}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }
 assert.ok(await adaptiveGuide.getByRole('button',{name:'Next ›'}).isDisabled());
 await adaptiveGuide.getByRole('button',{name:'‹ Previous'}).click();
 await adaptiveGuide.getByRole('heading',{name:'Less time',exact:true}).waitFor();
 await adaptiveGuide.getByText('What to check before applying',{exact:true}).click();
 await adaptiveGuide.getByText(/You can remove a flexible stop even if its new route cannot be checked/).waitFor();
 assert.equal(await page.evaluate(key=>localStorage.getItem(key),tripKey),null);
 await page.goBack();
 await feature.getByRole('link',{name:'Plan your first trip',exact:true}).click();
 await page.waitForURL('**/trip#trip-starter');
 await page.getByRole('form',{name:'Create a starter itinerary'}).waitFor();
 await page.getByRole('heading',{name:'My Trip',exact:true}).waitFor();
 await page.goBack();
 await page.locator('.ww-home-finale').getByRole('link',{name:'User Guide',exact:true}).click();
 const guide=page.getByRole('region',{name:'How it works'});
 await guide.getByRole('heading',{name:'Plan each day'}).waitFor();
 assert.equal(await guide.getByRole('listitem').count(),3);
 const guideBox=await guide.boundingBox(),trailBox=await page.getByRole('region',{name:'Interactive tool trail',exact:true}).boundingBox();
 assert.ok(guideBox.y+guideBox.height<=trailBox.y);
 const sample=await guide.getByRole('link',{name:'Open the Melbourne example',exact:true}).getAttribute('href');
 assert.equal(sample,'/trip/pip/preview');
 const exploreFirst=guide.getByRole('link',{name:'Start with Explore',exact:true});
 assert.equal(await guide.getByRole('link').first().textContent(),'Start with Explore →');
 await exploreFirst.click();
 await page.waitForURL('**/attractions');
 await page.goBack();
 await guide.getByRole('link',{name:'Make a trip instead',exact:true}).click();
 await page.waitForURL('**/trip#trip-starter');
 await page.getByRole('form',{name:'Create a starter itinerary'}).waitFor();
 assert.equal(await page.evaluate(key=>localStorage.getItem(key),tripKey),null);
});

test('home keeps all six global tools reachable without duplicate tiles and introduces the journey',async t=>{
 const page=await openLocal(t,{width:390,height:844});
 await page.goto(base);
 const hero=page.locator('.ww-home-hero'), finale=page.locator('.ww-home-finale');
 await finale.getByRole('link',{name:'User Guide',exact:true}).waitFor({state:'attached'});
 assert.equal(await hero.getByRole('link').count(),0);
 assert.deepEqual(await finale.getByRole('link').allTextContents(),['Start Exploring →','User Guide']);
 assert.equal(await page.locator('.ww-feature-strip').count(),0);
 const menu=page.getByRole('button',{name:'Open navigation',exact:true});
 await menu.click();
 const nav=page.getByRole('navigation',{name:'Main navigation'});
 assert.deepEqual(await nav.getByRole('link').evaluateAll(links=>links.map(link=>link.getAttribute('href'))),['/','/attractions','/events','/travel-essentials','/trip']);
 for(const link of await nav.getByRole('link').all())assert.equal(await link.isVisible(),true);
 await page.getByRole('button',{name:'Close navigation',exact:true}).click();
 const tags=page.locator('.ww-source-tags span');
 assert.deepEqual(await tags.allTextContents(),['Instagram','Facebook','TikTok','Reddit','Xiaohongshu / RED','Google Maps saved pins','Travel blogs','Screenshots','Guidebooks']);
 const pip=page.locator('.ww-inspiration-flight img');await pip.evaluate(img=>img.decode());
 assert.equal(await pip.evaluate(img=>img.naturalWidth),192);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await finale.getByRole('link',{name:'User Guide',exact:true}).click();
 await page.getByRole('heading',{name:'Plan your first trip.'}).waitFor();
});

for(const width of [390,1440])test('Home reveals the four photographic acts with substantial native scroll motion at '+width,async t=>{
 const page=await openLocal(t,{width,height:900});
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.goto(base);
 await page.locator('.ww-home-scene-caption .ww-kicker').last().waitFor({state:'attached'});
 assert.equal(await page.locator('.ww-home-scene-number').count(),0,'photographs are not obscured by numeric overlays');
 assert.deepEqual(await page.locator('.ww-home-scene-caption .ww-kicker').allTextContents(),['DISCOVER','PLAN','ADAPT','ALONG THE WAY']);
 const art=page.locator('.ww-home-scene-art').first();
 const motion=async fraction=>{
  await art.evaluate((el,f)=>window.scrollTo(0,window.scrollY+el.getBoundingClientRect().top-innerHeight*(1-f*.72)),fraction);
  await art.evaluate(el=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  return art.evaluate(el=>{
   const image=el.querySelector('img'),matrix=new DOMMatrix(getComputedStyle(image).transform);
   return {scale:matrix.a,x:matrix.e,clip:getComputedStyle(el).clipPath,arrival:Number(el.style.getPropertyValue('--arrival'))};
  });
 };
 const entering=await motion(.15),settled=await motion(1);
 assert.ok(entering.scale>1.22,'approaching chapter uses noticeable camera scale');
 assert.ok(Math.abs(entering.x)>20,'approaching chapter has noticeable lateral movement');
 assert.ok(settled.scale<1.02);
 assert.ok(entering.clip!==settled.clip);
 for(const img of await page.locator('.ww-home-scene-art img').all()){
  await img.evaluate(image=>image.decode());
  assert.ok(await img.evaluate(image=>image.naturalWidth>=1200));
 }
 await page.getByText('Meet Pip, your travel companion.',{exact:true}).waitFor();
 const flight=page.locator('.ww-inspiration-flight'),pip=flight.locator('img');
 const flightX=async fraction=>{
  await flight.evaluate((el,f)=>window.scrollTo(0,scrollY+el.getBoundingClientRect().top-innerHeight*(1-f*.72)),fraction);
  await flight.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  return pip.evaluate(el=>el.getBoundingClientRect().x);
 };
 assert.ok(await flightX(1)-await flightX(.15)>130,'Pip leads visibly across the source path');
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('.ww-home-scene-art img')).transform==='none');
 assert.equal(await art.evaluate(el=>getComputedStyle(el).clipPath),'none');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

for(const width of [390,1280])test('approved home travel story invites discovery, planning and adapting at '+width,async t=>{
 const page=await openLocal(t,{width,height:844});await page.goto(base);
 for(const [id,title,link,href] of [['discover','Remember that place you wanted to visit?','Find somewhere new','/attractions'],['plan','Wake up somewhere new.','Make a plan','/trip#trip-starter'],['adapt','Stay for another coffee.','See what could change','/help?tool=what-if']]){const scene=page.locator('#home-scene-'+id);await scene.getByRole('heading',{name:title,exact:true}).waitFor();assert.equal(await scene.getByRole('link',{name:link,exact:true}).getAttribute('href'),href);assert.equal(await scene.locator('img').count(),1);}
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});
