const {installArtworkFixture}=require('./fixtures/artwork-fixture.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');
test('User Guide reveals one island only after arrival and folds it before travel',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1120,height:940},geolocation:{latitude:-31.9523,longitude:115.8613},permissions:['geolocation']});await installArtworkFixture(page);
  await page.goto(base);
  fs.mkdirSync('test-reports/screenshots',{recursive:true});
  const actions=page.locator('.ww-home-actions');
  const explore=actions.getByRole('link',{name:'Start Exploring',exact:true}), guide=actions.getByRole('link',{name:'User Guide',exact:true});
  assert.equal(await explore.getAttribute('href'),'/attractions');
  assert.equal(await guide.getAttribute('href'),'/help');
  const [first,second]=await Promise.all([explore.boundingBox(),guide.boundingBox()]);
  assert.ok(second.x>first.x+first.width&&Math.abs(first.y-second.y)<4);
  assert.ok(Math.abs(second.width-first.width)<.5&&Math.abs(second.height-first.height)<.5,'Homepage buttons match on desktop');
  for(const width of [320,390,440]){
   await page.setViewportSize({width,height:780});
   const [mobilePrimary,mobileGuide]=await Promise.all([explore.boundingBox(),guide.boundingBox()]);
   assert.ok(Math.abs(mobileGuide.width-mobilePrimary.width)<.5&&Math.abs(mobileGuide.height-mobilePrimary.height)<.5,`Homepage buttons match at ${width}px: ${JSON.stringify([mobilePrimary,mobileGuide])}`);
   assert.ok(mobileGuide.y>=mobilePrimary.y+mobilePrimary.height&&mobileGuide.x+mobileGuide.width<=width,'Homepage buttons stack without overflow');
  }
  await page.setViewportSize({width:1120,height:940});
  await page.locator('.ww-home-hero').screenshot({path:'test-reports/screenshots/quick-start-home-desktop.png',animations:'disabled'});
  await guide.click();
  const journey=page.getByRole('region',{name:'Interactive tool trail'}),stops=journey.getByRole('navigation',{name:'Journey stops'});
  await journey.getByRole('heading',{name:'Choose your first tool',exact:true}).waitFor();
  assert.equal(await journey.locator('.ww-scene-field').count(),0);
  assert.equal(await journey.getByRole('heading',{name:'Check the agenda',exact:true}).count(),0);
  assert.deepEqual(await stops.getByRole('button').allTextContents(),['Weather','Explore','Agenda','My Trip','Currency']);
  assert.doesNotMatch(await journey.innerText(),/Cloudwatch Isle|Willowmere|Lantern Bay|Wisteria Cove|Coin Cove/);
  const mapArt=journey.locator('.ww-trail-landscape');
  await mapArt.evaluate(img=>img.decode());
  assert.deepEqual(await mapArt.evaluate(img=>[img.naturalWidth,img.naturalHeight]),[1440,960]);
  await journey.locator('.ww-trail-stage').screenshot({path:'test-reports/screenshots/quick-start-map-desktop.png',animations:'disabled'});
  await page.setViewportSize({width:390,height:840});
  const mobileMap=await journey.locator('.ww-trail-stage').boundingBox(), mobileStory=await journey.locator('.ww-journey-story').boundingBox();
  assert.ok(mobileStory.y>mobileMap.y+mobileMap.height);
  await journey.getByRole('button',{name:'Start the trail'}).click();
  await journey.getByText('Moving to the next tool…',{exact:true}).waitFor();
  const stepping=journey.locator('.ww-hiker-pose[data-gait=ready]');
  await stepping.waitFor();
  assert.equal(await stepping.count(),1);
  const beforeStep=await stepping.evaluate(el=>getComputedStyle(el).backgroundPositionX);
  await page.waitForFunction(previous=>{
   const el=document.querySelector('.ww-hiker-pose[data-gait=ready]');
   return el&&getComputedStyle(el).backgroundPositionX!==previous;
  },beforeStep);
  assert.equal(await journey.locator('.ww-scene-field').count(),0);
  await journey.getByRole('heading',{name:'Check the weather',exact:true}).waitFor();
  assert.equal(await stepping.count(),0);
  await journey.getByText(/forecast for your area/).waitFor();
  assert.equal(await journey.getByText(/Melbourne/).count(),0);
  await journey.getByRole('button',{name:'Use my location'}).click();
  await journey.getByText(/Near Perth/).waitFor();
  await journey.getByRole('img',{name:/checks the weather on her phone under the arches/}).waitFor();
  assert.equal(await journey.locator('.ww-scene-field').count(),1);
  await journey.getByRole('button',{name:'Next stop'}).click();
  await journey.locator('.ww-scene-folding').waitFor();
  await journey.getByText('Moving to the next tool…',{exact:true}).waitFor();
  assert.equal(await journey.locator('.ww-scene-field').count(),0);
  await journey.getByRole('heading',{name:'Explore what’s nearby',exact:true}).waitFor();
  await journey.getByRole('img',{name:/checks her phone along a flower-lined shopping street/}).waitFor();
  assert.equal((await journey.locator('.ww-story-eyebrow').textContent()).trim(),'Explore');
  await page.waitForFunction(()=>document.querySelector('img[src="/guide/user-guide/explore.webp"]')?.naturalWidth>0);
  await journey.getByRole('link',{name:'Show me how',exact:true}).click();
  await page.getByRole('heading',{name:'Find places near you',exact:true}).waitFor();
  const topics=page.getByRole('navigation',{name:'Guide topics'});
  assert.equal(await topics.getByRole('button',{name:'Agenda',exact:true}).count(),0);
  await page.locator('#guide-panel').getByText(/Use Stays for accommodation/).waitFor();
  assert.equal(await journey.getByRole('link',{name:'Open Explore',exact:true}).getAttribute('href'),'/attractions');
  assert.equal(await topics.getByRole('button',{name:'Food',exact:true}).count(),0);
  await journey.getByRole('button',{name:'Next stop'}).click();
  await journey.getByRole('heading',{name:'Check the agenda',exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelector('img[src="/guide/user-guide/agenda.webp"]')?.naturalWidth>=1200);
  assert.ok(await page.locator('.ww-quick-start').evaluate(el=>el.scrollWidth<=el.clientWidth+2));
  await page.setViewportSize({width:1120,height:940});
  const desktopScene=await journey.locator('.ww-journey-visual').boundingBox(), desktopStory=await journey.locator('.ww-journey-story').boundingBox();
  const title=journey.getByRole('heading',{name:'Check the agenda',exact:true});
  assert.equal(await title.evaluate(el=>{const range=document.createRange();range.selectNodeContents(el);return range.getClientRects().length;}),1);
  assert.ok(desktopStory.x>desktopScene.x+desktopScene.width);
  assert.ok(Math.abs(desktopStory.y-desktopScene.y)<.5&&Math.abs(desktopStory.height-desktopScene.height)<.5,'Story and artwork line up top and bottom');
  await page.locator('.ww-quick-start').screenshot({path:'test-reports/screenshots/quick-start-events-desktop.png',animations:'disabled'});
  await stops.getByRole('button',{name:'My Trip',exact:true}).click();
  await journey.getByRole('heading',{name:'Plan in My Trip',exact:true}).waitFor();
  await journey.getByRole('link',{name:'Show me how',exact:true}).click();
  assert.deepEqual(await topics.getByRole('button').allTextContents(),['Explore','Agenda','Weather','World clock','Currency','My Trip','What If','Pip']);
  await topics.getByRole('button',{name:'Pip',exact:true}).click();
  await page.getByRole('link',{name:'See a sample plan',exact:true}).click();
  await page.getByText(/Sample data only/).waitFor();
 }finally{await browser.close();}
});

test('Desktop picture stays still and the story never overlaps during island travel',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1024,height:850}});await installArtworkFixture(page);
  await page.goto(base+'/help');
  const journey=page.getByRole('region',{name:'Interactive tool trail'});
  const picture=journey.locator('.ww-trail-stage'),visual=journey.locator('.ww-journey-visual'),story=journey.locator('.ww-journey-story');
  await journey.getByRole('button',{name:'Start the trail'}).waitFor();
  await page.evaluate(()=>document.fonts.ready);
  await page.waitForTimeout(300); // Allow initial font/layout stabilization before measuring geometry.
  // User Guide now begins above the trail; distinguish viewport scrolling from layout movement.
  await journey.getByRole('button',{name:'Start the trail'}).scrollIntoViewIfNeeded();
  const documentPicture=()=>picture.evaluate(el=>{const r=el.getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height};});
  const dock=await documentPicture();
  const check=async()=>{
   const [p,v,s,placement]=await Promise.all([picture.boundingBox(),visual.boundingBox(),story.boundingBox(),documentPicture()]);
   for(const edge of ['x','y','width','height'])assert.ok(Math.abs(placement[edge]-dock[edge])<1,'Picture did not shift: '+edge);
   assert.ok(s.x>p.x+p.width&&Math.abs(s.y-v.y)<1&&Math.abs(s.height-v.height)<1,'Story stays next to the full visual at the same height');
   assert.equal(await picture.evaluate(el=>{const a=el.getBoundingClientRect();return el.contains(document.elementFromPoint(a.left+a.width/2,a.top+80))}),true);
  };
  await check();
  await journey.getByRole('button',{name:'Start the trail'}).click();
  await journey.getByText('Moving to the next tool…',{exact:true}).waitFor();
  await check();
  await journey.locator('.ww-scene-revealing').waitFor();
  await check();
  await journey.getByRole('heading',{name:'Check the weather'}).waitFor();
  await check();
  await journey.getByRole('button',{name:'Next stop'}).click();
  await journey.locator('.ww-scene-folding').waitFor();
  await check();
 }finally{await browser.close()}
});

test('My Trip keeps saved places, budget and Pip without the intro panel',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();await installArtworkFixture(page);
  await page.goto(base+'/trip');
  assert.equal(await page.getByRole('region',{name:'Plan your way'}).count(),0);
  const sections=page.getByRole('navigation',{name:'My Trip sections'});
  await page.getByRole('navigation',{name:'My Trip sections'}).getByRole('link',{name:'My Favorites',exact:true}).click();
  await page.getByRole('region',{name:'Saved places'}).waitFor();
  await sections.getByRole('link',{name:'Daily Spending',exact:true}).click();
  await page.getByRole('region',{name:'Daily log'}).waitFor();
  await page.getByRole('button',{name:'Ask Pip',exact:true}).click();
  await page.getByRole('textbox',{name:'Ask Pip',exact:true}).waitFor();
 }finally{await browser.close()}
});

test('All five right-side guides fit without a scrollbar at normal desktop sizes',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:900,height:900}});await installArtworkFixture(page);
  await page.goto(base+'/help');
  const journey=page.getByRole('region',{name:'Interactive tool trail'});
  const guide=journey.locator('.ww-story-content');
  for (const [isle,title] of [['Weather','Check the weather'],['Explore','Explore what’s nearby'],['Agenda','Check the agenda'],['My Trip','Plan in My Trip'],['Currency','Check exchange rates']]){
   await journey.getByRole('button',{name:isle,exact:true}).click();
   await journey.getByRole('heading',{name:title,exact:true}).waitFor();
   for(const width of [900,1024,1120]){
    await page.setViewportSize({width,height:900});
    const [scroll,client]=await guide.evaluate(el=>[el.scrollHeight,el.clientHeight]);
    assert.ok(scroll<=client+1,isle+' at '+width+'px: '+scroll+' > '+client);
   }
   await page.setViewportSize({width:900,height:900});
  }
 }finally{await browser.close();}
});

test('Dock call to action is compact and five station scenes use complete, correctly sized illustrations',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:1120,height:900}});await installArtworkFixture(page);
  await page.goto(base+'/help');const journey=page.getByRole('region',{name:'Interactive tool trail'});
  const start=journey.getByRole('button',{name:'Start the trail'});await start.waitFor();
  const [cta,panel]=await Promise.all([start.boundingBox(),journey.locator('.ww-journey-story').boundingBox()]);
  assert.ok(cta.width<panel.width*.65,'start does not span the panel');
  for (const [isle,title] of [['Weather','Check the weather'],['Explore','Explore what’s nearby'],['Agenda','Check the agenda'],['My Trip','Plan in My Trip']]){
   await journey.getByRole('button',{name:isle,exact:true}).click();
   await journey.getByRole('heading',{name:title,exact:true}).waitFor();
   const scene=journey.locator('.ww-scene-field'),art=scene.getByRole('img');
   const [frame,photo]=await Promise.all([scene.boundingBox(),art.boundingBox()]);
   assert.ok(frame&&photo&&photo.x<=frame.x+.5&&photo.y<=frame.y+.5&&photo.x+photo.width>=frame.x+frame.width-.5&&photo.y+photo.height>=frame.y+frame.height-.5,isle+' fills the scenic frame');
   await art.evaluate(img=>img.decode());
   assert.equal(await scene.locator('.ww-scene-traveler[aria-hidden="true"] .ww-hiker-pose:not([data-walking])').count(),0,'each painted-in traveler is part of the artwork without a duplicate sprite');
   assert.equal(await scene.locator('.ww-painted-pip,.ww-scene-traveler').count(),0,'photographic scene has no sticker overlay');
   assert.equal(await journey.getByRole('button',{name:'Ask Pip about this tool',exact:true}).count(),1);
   assert.equal(await scene.locator('img[alt=""]').count(),0,'the old separate traveler image is not rendered');
  }
 }finally{await browser.close()}
});

test('Pip stays in the guide panel, never on a photo, and opens the real assistant without a model call',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  for(const width of [320,390,1120]){
   const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});await installArtworkFixture(page);
   let requests=0;page.on('request',request=>{if(request.url().includes('/api/travel-agent'))requests++});
   await page.goto(base+'/help');
   const trail=page.getByRole('region',{name:'Interactive tool trail'});
   const dockPip=trail.getByRole('button',{name:'Ask Pip about this tool',exact:true});
   await dockPip.waitFor();
   assert.ok(await dockPip.locator('img').evaluate(img=>img.decode().then(()=>img.naturalWidth===192)));
   assert.equal(await trail.locator('.ww-trail-overview .ww-guide-pip').count(),0);
   const stops=trail.getByRole('navigation',{name:'Journey stops'});
   for(const name of ['Weather','Explore','Agenda','My Trip','Currency']){
    await stops.getByRole('button',{name,exact:true}).click();
    const art=trail.getByRole('figure',{name:name+' illustration'});
    await art.waitFor();
    await art.getByRole('img').evaluate(img=>img.decode());
    assert.equal(await art.locator('.ww-painted-pip,.ww-scene-traveler,.ww-guide-pip').count(),0);
    const chip=trail.getByRole('button',{name:'Ask Pip about this tool',exact:true});
    const [button,photo,panel]=await Promise.all([chip.boundingBox(),art.boundingBox(),trail.locator('.ww-journey-story').boundingBox()]);
    assert.ok(button&&photo&&panel);
    assert.ok(button.x>=panel.x&&button.x+button.width<=panel.x+panel.width+1&&button.y>=panel.y&&button.y+button.height<=panel.y+panel.height+1);
    assert.ok(button.x>=photo.x+photo.width||button.y>=photo.y+photo.height,'Pip guide control never overlaps the photo');
    assert.ok(button.height>=(width<=600?44:30));
    assert.equal(await chip.locator('img').evaluate(img=>img.decode().then(()=>img.naturalWidth)),192);
   }
   const chip=trail.getByRole('button',{name:'Ask Pip about this tool',exact:true});
   await chip.click();
   const assistant=page.getByRole('complementary',{name:'Pip travel assistant'});
   await assistant.waitFor();
   await assistant.getByRole('textbox',{name:'Ask Pip',exact:true}).waitFor();
   assert.equal(requests,0,'opening guide assistance never sends a model request');
   await page.close();
  }
 }finally{await browser.close();}
});

test('My Trip recovers valid records and reflects an explicitly saved Pip draft immediately',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({timezoneId:'UTC'});await installArtworkFixture(page);
  // Keep this recovery fixture active even when the destination has crossed midnight.
  await page.clock.setFixedTime(new Date('2031-03-09T20:00:00Z'));
  const itineraryKey='wander.pip.itineraries.v1';
  const draft={destination:'Tokyo',currency:'JPY',budget:50000,startDate:'2031-03-12',days:[{items:[{title:'Visit a museum',time:'10:00'}]}]};
  await page.addInitScript(({key,draft})=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem(key,JSON.stringify([null,{id:'bad',days:[null]},{...draft,id:'existing',name:'Existing itinerary'}]));sessionStorage.setItem('seeded','1');}},{key:itineraryKey,draft});
  await page.route('**/api/travel-agent',route=>{const {question}=route.request().postDataJSON();return route.fulfill({json:question==='Plan a trip to Tokyo for 2 days with a JPY 8000 budget and museums.'?{answer:'Tokyo draft ready.',itinerary:{...draft,budget:8000,startDate:'2031-03-20',days:[...draft.days,{items:[{title:'Visit another museum',time:'10:00'}]}]}}:{answer:'A later chat reply.'}});});
  await page.goto(base+'/trip');
  await page.getByRole('link',{name:'Tokyo · 1 days'}).waitFor();
  assert.equal(await page.getByRole('link',{name:/Tokyo · 1 days/}).count(),1);
  await page.getByRole('button',{name:'Ask Pip',exact:true}).click();
  const panel=page.getByRole('complementary',{name:'Pip travel assistant'}),input=panel.getByRole('textbox',{name:'Ask Pip'});
  await input.fill('Plan a trip to Tokyo for 2 days with a JPY 8000 budget and museums.');await panel.getByRole('button',{name:'Send',exact:true}).click();
  await page.waitForURL('**/trip/draft/*');
  assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key))[2].id,itineraryKey),'existing','draft is not saved without confirmation');
  await page.getByRole('link',{name:'Back to My Trip',exact:true}).click();
  await page.getByRole('link',{name:/Continue .* draft/}).click();
 await page.getByRole('region',{name:'Trip draft',exact:true}).getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
  await page.getByRole('button',{name:'Save to My Trip',exact:true}).click();
  await page.getByRole('status').filter({hasText:'Trip saved'}).waitFor();
  await page.getByRole('link',{name:'Go to My Trip',exact:true}).click();
  await page.getByRole('link',{name:/^Tokyo, Japan · 2 days ·/}).waitFor();
  assert.equal(await page.getByRole('link',{name:/^Tokyo · 1 days ·/}).count(),1,'older trip remains unchanged');
  const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key))[0],itineraryKey);
  assert.equal(Object.hasOwn(saved,'conversation'),false,'freshly saved itineraries must not contain chat');
  assert.equal(saved.budget,8000);assert.equal(saved.days.length,2);
  await page.locator('a[href="/trip/pip/'+saved.id+'"]').click();
  await page.getByRole('region',{name:'Itinerary',exact:true}).waitFor();
  assert.equal(await page.getByText('View conversation with Pip',{exact:true}).count(),0);
  const previous=await page.getByRole('combobox',{name:'Itinerary day'}).locator('option').count();
  assert.equal(previous,2);
  await page.goto(base+'/trip/pip/does-not-exist');
  await page.waitForURL('**/trip');
  assert.equal(await page.getByRole('region',{name:'Itinerary',exact:true}).count(),0,'unknown link never opens an unrelated plan');
 }finally{await browser.close()}
});


test('Pip shows a waiting hint only while generating a reply',async()=>{
 const browser=await chromium.launch({headless:true});
 let release;
 const pending=new Promise(resolve=>{release=resolve;});
 try{
  const page=await browser.newPage();await installArtworkFixture(page);
  await page.route('**/api/travel-agent',async route=>{await pending;await route.fulfill({json:{answer:'Try the Tokyo National Museum.'}});});
  await page.goto(base+'/trip');
  await page.getByRole('button',{name:'Ask Pip',exact:true}).click();
  const panel=page.getByRole('complementary',{name:'Pip travel assistant'});
  const hint=panel.getByRole('status').filter({hasText:'Generating… This may take a little longer.'});
  assert.equal(await hint.count(),0);
  await panel.getByRole('textbox',{name:'Ask Pip',exact:true}).fill('Recommend a museum in Tokyo.');
  await panel.getByRole('button',{name:'Send',exact:true}).click();
  await hint.waitFor();
  release();
  await panel.getByText('Try the Tokyo National Museum.',{exact:false}).waitFor();
  assert.equal(await hint.count(),0);
 }finally{release();await browser.close();}
});

test('My Trip creates, edits and reopens a plan even without Pip',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();await installArtworkFixture(page);let agentRequests=0;
  await page.route('**/api/travel-agent',route=>{agentRequests++;return route.fulfill({status:503,json:{message:'Pip offline'}});});
  await page.goto(base+'/trip');
  await page.getByRole('button',{name:'Ask Pip',exact:true}).waitFor();
  await page.getByText('Make a trip',{exact:true}).click();
  const form=page.getByRole('form',{name:'Create a starter itinerary'});
  await form.getByLabel('Destination',{exact:true}).fill('Tokyo');
  await form.getByLabel('Start date',{exact:true}).fill('2027-04-10');
  await form.getByLabel('Days',{exact:true}).fill('11');
  if(!await form.getByLabel('Departure city',{exact:true}).inputValue())await form.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
  await form.getByRole('button',{name:'Review trip',exact:true}).click();
 await page.getByRole('button',{name:'Save to My Trip',exact:true}).click();
  await page.waitForURL('**/trip/pip/*');
  await page.getByRole('region',{name:'Itinerary',exact:true}).waitFor();
  await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Settings',exact:true}).click();
 assert.equal(await page.getByLabel('Planned budget (JPY)',{exact:true}).count(),0);
 await page.getByRole('link',{name:'View trip budget',exact:true}).click();
 await page.getByLabel('Planned budget (JPY)',{exact:true}).fill('25000');
 await page.getByRole('button',{name:'Save planned budget',exact:true}).click();
 await page.getByText('Budget saved: JPY 25,000.',{exact:true}).waitFor();
 await page.getByRole('region',{name:'Trip budgets',exact:true}).getByRole('link',{name:'Open plan',exact:true}).click();
  assert.equal(await page.getByRole('combobox',{name:'Itinerary day'}).locator('option').count(),11);
  await page.getByRole('heading',{name:'Day 1 · 2027-04-10'}).waitFor();
  await page.getByRole('button',{name:'Add stop',exact:true}).click();
  const change=page.getByLabel('Stop name',{exact:true});
  await change.fill('Visit a museum of your choice');
  await page.getByRole('button',{name:'Save stop',exact:true}).click();
  await page.getByRole('heading',{name:'Visit a museum of your choice'}).waitFor();
  await page.reload();
  await page.getByRole('heading',{name:'Visit a museum of your choice'}).waitFor();
  await page.getByRole('button',{name:'Next day',exact:true}).click();
  await page.getByRole('heading',{name:'Day 2 · 2027-04-11'}).waitFor();
  assert.equal(agentRequests,0);
 }finally{await browser.close();}
});

test('Pip keeps the question after a failed plan and lets the user resend or switch to manual',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:840}});await installArtworkFixture(page);
  const reqs=[];
  await page.route('**/api/travel-agent',route=>{
   reqs.push(route.request().postDataJSON());
   if(reqs.length===1)return route.fulfill({status:504,json:{message:'Server timeout.'}});
   return route.fulfill({json:{answer:"I couldn't finish your plan. Send your request again and I'll give it another go.",itineraryIncomplete:true}});
  });
  await page.goto(base+'/trip');await page.getByRole('button',{name:'Ask Pip',exact:true}).click();
  const panel=page.getByRole('complementary',{name:'Pip travel assistant'}),input=panel.getByRole('textbox',{name:'Ask Pip'});
  const ask='Plan a trip to Tokyo for 2 days with a JPY 8000 budget and museums.';
  await input.fill(ask);await panel.getByRole('button',{name:'Send',exact:true}).click();
  await panel.getByText(/No trip draft came back, and nothing was saved/).waitFor();
  assert.equal(await input.evaluate(el=>el.value),ask);
  assert.equal(reqs.length,1,'a retry is never sent without the user clicking');
  assert.doesNotMatch(await panel.innerText(),/504|quota|model or provider/i);
  await panel.getByRole('button',{name:'Send',exact:true}).click();
  await panel.getByText(/Send your request again/).last().waitFor();
  await page.waitForFunction(()=>!document.querySelector('.pip-panel p[role="status"]'));
  assert.equal(reqs.length,2);assert.deepEqual(reqs[1].history,[]);
  assert.equal(await input.evaluate(el=>el.value),ask);
  assert.equal(await panel.getByRole('button',{name:'Save plan'}).count(),0);
  await panel.getByRole('link',{name:/Make a plan without Pip/}).last().click();
  await page.waitForURL('**/trip#trip-starter');
  await page.getByRole('form',{name:'Create a starter itinerary'}).waitFor();
  assert.equal(await panel.count(),0);
 }finally{await browser.close();}
});

test('the compact footer keeps essentials and uses one font size on mobile and desktop',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();await installArtworkFixture(page);
  for(const [width,year] of [[390,2026],[1280,2028]]){
   await page.clock.setFixedTime(new Date(year,5,15,12));
   await page.setViewportSize({width,height:840});await page.goto(base);
   const footer=page.getByRole('contentinfo'),nav=footer.getByRole('navigation',{name:'Trust and policies'}),support=footer.getByRole('navigation',{name:'Help and information'});
   await nav.waitFor(); await support.waitFor();
   assert.deepEqual(await nav.getByRole('link').allTextContents(),['Privacy Policy','Security','Terms of Use']);
   assert.deepEqual(await support.getByRole('link').allTextContents(),['User Guide','Data & pricing']);
   const tagline=footer.getByText(width<=640?'Plan trips and track spending.':'Plan your days and keep track of what you spend.',{exact:true});
   await tagline.waitFor();
   assert.equal(await tagline.evaluate(el=>{const r=document.createRange();r.selectNodeContents(el);return r.getClientRects().length;}),1,'the visible tagline fits one line');
   await footer.getByText(`© ${year} WanderWhiz. All rights reserved.`,{exact:true}).waitFor();
   const {releaseVersion,releaseLabel}=require('../../src/app/release.ts');
   const beta=/^(\d+\.\d+)\.\d+-beta\.(\d+(?:\.\d+)*)$/.exec(releaseVersion);
   assert.equal(releaseLabel,beta?`v${beta[1]} · Beta ${beta[2]}`:`v${releaseVersion}`);
   const version=footer.getByText(releaseLabel,{exact:true});
   await version.waitFor();
   const versionText=await version.textContent();
   assert.equal(versionText,releaseLabel);
   assert.equal(await footer.getByRole('link',{name:/RZ portfolio/}).count(),0);
   const currentURL=page.url();
   const opener=support.getByRole('button',{name:'About WanderWhiz',exact:true});
   await opener.click();
   const dialog=page.getByRole('dialog',{name:'About WanderWhiz',exact:true});
   await dialog.waitFor();
   assert.equal(page.url(),currentURL);
   assert.match(await dialog.getByRole('link',{name:'RZ portfolio: WanderWhiz case study'}).getAttribute('href'),/\/projects#project-wander$/);
   await page.keyboard.press('Escape');
   await dialog.waitFor({state:'hidden'});
   assert.equal(await opener.evaluate(button=>document.activeElement===button),true);
   await nav.getByRole('link',{name:'Privacy Policy',exact:true}).click();
   await page.waitForURL('**/privacy');
   assert.equal(await version.textContent(),versionText,'the release number is the same on other pages');
   assert.equal(await footer.getByText(/my own travel experiences/).count(),0);
   assert.equal(await footer.getByRole('link',{name:/Feedback on GitHub/i}).count(),0);
   assert.equal(await footer.getByRole('link',{name:'Security',exact:true}).getAttribute('href'),'/security');
   await footer.getByRole('link',{name:/Open-Meteo/}).waitFor();
   await footer.getByRole('link',{name:/OpenStreetMap/}).waitFor();
   const sizes=await footer.locator('strong,p,a').evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).fontSize));
   assert.equal(new Set(sizes).size,1);
   assert.ok(await footer.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  }
 }finally{await browser.close();}
});

test('User Guide offers a direct tool guide without starting the trail',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});await installArtworkFixture(page);
  await page.goto(base+'/help');
  await page.getByRole('button',{name:'Skip to the tool guide'}).click();
  await page.getByRole('navigation',{name:'Guide topics'}).getByRole('button',{name:'Explore',exact:true}).click();
  await page.getByText(/Choose Sightseeing, Food & Drink, Stays, Transport or Travel Essentials/).waitFor();
  assert.equal(await page.getByRole('link',{name:'Open Explore',exact:true}).getAttribute('href'),'/attractions');
  assert.equal(await page.getByRole('navigation',{name:'Guide topics'}).getByRole('button',{name:'Food',exact:true}).count(),0);
  assert.equal(await page.locator('.ww-scene-field').count(),0);
  assert.equal(await page.locator('#guide-tools').evaluate(el=>el.open),true);
  await page.getByRole('heading',{name:'Choose your first tool'}).waitFor();
 }finally{await browser.close();}
});

test('My Trip opens Pip directly into planning without an extra send',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});await installArtworkFixture(page);
  let requests=0;page.on('request',request=>{if(request.url().includes('/api/travel-agent'))requests++;});
  await page.goto(base+'/trip');
  await page.getByRole('link',{name:'Make a trip'}).click();
  await page.getByRole('form',{name:'Create a starter itinerary'}).waitFor();
  await page.getByRole('button',{name:'Ask Pip to plan'}).click();
  const pip=page.getByRole('complementary',{name:'Pip travel assistant'});
  const input=pip.getByRole('textbox',{name:'Ask Pip'});
  await pip.getByRole('heading',{name:'Where are you leaving from?',exact:true}).waitFor();
  assert.equal(await input.count(),0);
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Where are you leaving from?');
  await pip.getByRole('button',{name:'Open chat while planning',exact:true}).click();
  assert.equal(await input.inputValue(),'');
  assert.equal(requests,0);
  await page.route('**/api/travel-agent',route=>route.fulfill({json:{answer:'I can help with that Brisbane itinerary.'}}));
  await input.fill('Brisbane for four days');
  const [request]=await Promise.all([page.waitForRequest(r=>r.url().includes('/api/travel-agent')),pip.getByRole('button',{name:'Send',exact:true}).click()]);
  assert.equal(request.postDataJSON().question,'Brisbane for four days');
  assert.ok(request.postDataJSON().history.some(turn=>turn.content==='Plan a trip'));
  await pip.getByText('I can help with that Brisbane trip plan.').waitFor();
  await pip.getByRole('button',{name:'Minimise Pip'}).click();
  await page.getByRole('navigation',{name:'My Trip sections'}).getByRole('link',{name:'Daily Spending',exact:true}).click();
  const log=page.getByRole('region',{name:'Daily log'});
  await log.getByRole('form',{name:'Log an expense',exact:true}).getByLabel('Expense currency',{exact:true}).waitFor();
  await log.getByText('Recorded as everyday spending.',{exact:true}).waitFor();
  assert.equal(requests,1);
 }finally{await browser.close();}
});

test('Currency is the optional fifth stop with its own scene and tool link',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1120,height:900},reducedMotion:'reduce'});await installArtworkFixture(page);
  await page.goto(base+'/help');
  const trail=page.getByRole('region',{name:'Interactive tool trail'});
  const cove=trail.getByRole('button',{name:'Open the Currency stop'});
  const stops=trail.getByRole('navigation',{name:'Journey stops'}).getByRole('button');
  await cove.waitFor(); // The guide loads after the page shell.
  assert.deepEqual(await stops.locator('.ww-stop-name').allTextContents(),['Weather','Explore','Agenda','My Trip','Currency']);
  await page.waitForFunction(()=>document.querySelector('.ww-trail-landscape')?.naturalWidth>0);
  assert.equal(await trail.locator('.ww-coin-island-paint').count(),0,'no painted island overlay interrupts the photographic overview');
  for(const width of [1120,390,320]){
   await page.setViewportSize({width,height:900});
   const map=await trail.locator('.ww-trail-stage').boundingBox();
   const booth=await cove.boundingBox();
   assert.ok(map&&booth&&booth.width>=44&&booth.height>=44);
   assert.ok(booth.x>=map.x&&booth.y>=map.y&&booth.x+booth.width<=map.x+map.width&&booth.y+booth.height<=map.y+map.height);
  }
  assert.equal(await cove.locator('span').evaluate(el=>getComputedStyle(el).opacity),'1');
  await cove.click();
  await trail.getByRole('heading',{name:'Check exchange rates'}).waitFor();
  const painting=trail.getByRole('img',{name:/checks travel money/});
  await painting.waitFor();
  assert.equal(await painting.getAttribute('src'),'/guide/user-guide/currency.webp');
  await painting.evaluate(img=>img.decode());
  assert.equal(await stops.count(),5);
  await page.getByRole('link',{name:'Open Currency converter'}).click();
  await page.waitForURL('**/currency');
 }finally{await browser.close();}
});

test('User Guide explains the current trip workflow and local data without promising automatic sync',async t=>{
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:320,height:850},reducedMotion:'reduce'});await installArtworkFixture(page);
 await page.goto(base+'/help');
 const trail=page.getByRole('region',{name:'Interactive tool trail'});
 await trail.getByRole('button',{name:'Skip to the tool guide',exact:true}).waitFor();
 assert.deepEqual(await trail.locator('.ww-journey-stops .ww-stop-name').allTextContents(),['Weather','Explore','Agenda','My Trip','Currency']);
 await trail.getByRole('button',{name:'Skip to the tool guide',exact:true}).click();
 const nav=page.getByRole('navigation',{name:'Guide topics'});
 const panel=page.locator('#guide-panel');
 await nav.getByRole('button',{name:'My Trip',exact:true}).click();
 await panel.getByText(/Free activities only/).waitFor();
 await panel.getByText('Good to know',{exact:true}).click();
 await panel.getByText(/Signing in alone does not move or update a trip/).waitFor();
 assert.equal(await panel.getByRole('link',{name:'How travel data is stored',exact:true}).getAttribute('href'),'/privacy');
 await nav.getByRole('button',{name:'Pip',exact:true}).click();
 await panel.getByRole('heading',{name:'Make a trip with Pip, one question at a time',exact:true}).waitFor();
 await panel.getByText(/choose Save to My Trip only when it’s ready/).waitFor();
 assert.equal(await panel.getByText('Save itinerary',{exact:true}).count(),0);
 for(const width of [320,1120]){
  await page.setViewportSize({width,height:850});
  assert.ok(await page.locator('.ww-quick-start').evaluate(el=>el.scrollWidth<=el.clientWidth+2));
 }
});

test('Pip quota pause explains the wait without retrying or losing manual planning',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:840}});await installArtworkFixture(page);
  let requests=0;
  await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
  await installArtworkFixture(page);
  await page.route('**/api/travel-agent',route=>{
   requests++;
   return route.fulfill({status:429,headers:{'Retry-After':'120'},json:{code:'free_quota_paused'}});
  });
  await page.goto(base+'/trip');
  await page.getByRole('button',{name:'Ask Pip',exact:true}).click();
  const panel=page.getByRole('complementary',{name:'Pip travel assistant'});
  const input=panel.getByRole('textbox',{name:'Ask Pip'});
  const question='Plan a trip to Tokyo for 2 days with a JPY 8000 budget and museums.';
  await input.fill(question);await panel.getByRole('button',{name:'Send',exact:true}).click();
  await panel.getByRole('alert').filter({hasText:'Pip has reached its free limit'}).waitFor();
  assert.equal(await input.inputValue(),question);
  assert.equal(requests,1);
  await panel.getByRole('button',{name:'Send',exact:true}).click();
  await panel.getByRole('alert').filter({hasText:'Pip has reached its free limit'}).nth(1).waitFor();
  assert.equal(requests,1,'the confirmed cooldown suppresses another model request');
  await panel.getByRole('link',{name:/Make a plan without Pip/}).last().click();
  await page.getByRole('form',{name:'Create a starter itinerary'}).waitFor();
  assert.equal(requests,1);
 }finally{await browser.close();}
});

test('the My Trip painting opens all six What If scenes in place and restores focus on return',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  for(const width of [320,390,1120]){
   const page=await browser.newPage({viewport:{width,height:820},reducedMotion:width===1120?'no-preference':'reduce'});await installArtworkFixture(page);
   await page.goto(base+'/help');
   const guide=page.getByRole('region',{name:'How it works'});
   assert.equal(await guide.getByRole('heading',{name:'Try What If',exact:true}).count(),0);
   const journey=page.getByRole('region',{name:'Interactive tool trail'});
   const stops=journey.getByRole('navigation',{name:'Journey stops'});
   await stops.getByRole('button',{name:'My Trip',exact:true}).click();
   assert.equal(await stops.getByRole('button').count(),5);
   const stage=journey.locator('.ww-trail-stage');
   const dialogue=stage.getByRole('button',{name:/What if plans change\?/});
   const back=stage.getByRole('button',{name:'Back to My Trip illustration'});
   const card=journey.locator('.ww-journey-story');
   const tryWhatIf=card.getByRole('link',{name:'Try What If',exact:true});
   await dialogue.waitFor();
   assert.equal(await dialogue.count(),1);
   for(const button of await stops.getByRole('button').all()){
    await button.hover();
    assert.equal(await button.evaluate(el=>getComputedStyle(el).textDecorationLine),'none');
   }
   assert.equal(await stops.getByRole('button',{name:'My Trip',exact:true}).getAttribute('aria-current'),'step');
   assert.equal(await dialogue.evaluate(el=>{
    const range=document.createRange();range.selectNodeContents(el);
    return range.getClientRects().length;
   }),1,'speech must fit on one visible line');
   await dialogue.hover();
   assert.equal(await dialogue.evaluate(el=>getComputedStyle(el).textDecorationLine),'none');
   const checkGuidePip=async()=>{
    assert.equal(await stage.locator('.ww-painted-pip,.ww-scene-traveler,.ww-guide-pip').count(),0);
    const button=card.getByRole('button',{name:'Ask Pip about this tool',exact:true});
    assert.equal(await button.count(),1);
    const [chip,photo]=await Promise.all([button.boundingBox(),stage.boundingBox()]);
    assert.ok(chip&&photo&&(chip.x>=photo.x+photo.width||chip.y>=photo.y+photo.height),'Pip stays outside the photographic scene');
   };
   await checkGuidePip();
   assert.deepEqual(await dialogue.evaluate(el=>{const css=getComputedStyle(el);return [css.backgroundColor,css.color];}),['rgba(15, 35, 30, 0.2)','rgb(255, 255, 255)']);
   assert.equal(await tryWhatIf.isVisible(),false);
   const [original,chip,frame]=await Promise.all([dialogue.boundingBox(),stage.locator('.ww-scene-caption').boundingBox(),stage.boundingBox()]);
   assert.ok((original.y>=chip.y+chip.height+4||original.x>=chip.x+chip.width+4)&&original.x>=frame.x&&original.x+original.width<=frame.x+frame.width&&original.y>=frame.y,`speech fits inside the painting at ${width}px: ${JSON.stringify({original,chip,frame})}`);
   assert.ok(original.width<=frame.width*(width>600?.4:.65)&&original.height<=32,`speech is compact at ${width}px: ${original.width} × ${original.height}`);
   if(width===390){
    fs.mkdirSync('test-reports/screenshots',{recursive:true});
    await stage.screenshot({path:'test-reports/screenshots/quick-start-my-trip-painting-mobile.png'});
   }
   if(width===1120){
    const animation=dialogue.evaluate(el=>new Promise(resolve=>el.addEventListener('animationstart',e=>resolve(e.animationName),{once:true})));
    await dialogue.click();
    assert.equal(await animation,'ww-speech-nudge');
   }else await dialogue.click();
   await back.waitFor();
   await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Back to My Trip illustration');
   const selectors=stage.getByRole('group',{name:'What If scenes'});
   const sceneButtons=selectors.getByRole('button');
   assert.equal(await selectors.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(15, 35, 30, 0.2)');
   assert.equal(await sceneButtons.first().evaluate(el=>getComputedStyle(el).color),'rgb(255, 255, 255)');
   assert.equal(await stage.getByRole('link',{name:'Try What If'}).count(),0);
   assert.equal(await stage.locator('.ww-whatif-example').count(),0);
   assert.ok(await tryWhatIf.isVisible());
   assert.deepEqual(await sceneButtons.allTextContents(),['Bad weather','Sleep more','Walk less','Spend less','Less time','Skip a stop']);
   const paths=new Set();
   for(const label of await sceneButtons.allTextContents()){
    const button=selectors.getByRole('button',{name:label,exact:true});
    await button.click();
    assert.equal(await button.getAttribute('aria-pressed'),'true');
    assert.equal(await card.getByRole('heading',{name:label,exact:true}).count(),1);
    assert.ok(await card.locator('.ww-whatif-example-line').isVisible());
    const instructions=card.getByRole('list',{name:label+' instructions'});
    assert.equal(await instructions.getByRole('listitem').count(),3,label+' has three practical steps');
    assert.ok(await instructions.isVisible());
    const instructionText=await instructions.innerText();
    const distinct={ 'Bad weather':'destination forecast','Sleep more':'when to finish','Walk less':'reduction goal','Spend less':'savings goal','Less time':'finish time','Skip a stop':'Remove stop only'};
    assert.ok(instructionText.includes(distinct[label]),label+' shows its own actual controls');
    assert.ok(await card.getByText('Nothing changes until you confirm. Undo is available after applying.').isVisible());
    assert.equal(await stage.locator('.ww-whatif-scene .ww-hiker-pose').count(),0,'all six What If figures are part of the painting, without a duplicate sprite');
    await checkGuidePip();
    paths.add(await stage.locator('.ww-whatif-scene img').evaluate(async img=>{await img.decode();return img.getAttribute('src');}));
    if(label==='Skip a stop'&&width!==320)await stage.screenshot({path:`test-reports/screenshots/quick-start-woodland-pip-${width}.png`,animations:'disabled'});
   }
   assert.deepEqual([...paths],[
    '/guide/user-guide/rain.webp','/guide/user-guide/sleep.webp',
    '/guide/user-guide/walk.webp','/guide/user-guide/spend.webp',
    '/guide/user-guide/time.webp','/guide/user-guide/skip.webp',
   ],'the six What If scenes each open their own setting');
   await selectors.getByRole('button',{name:'Bad weather',exact:true}).click();
   assert.equal(await card.getByRole('link',{name:'Check the weather',exact:true}).getAttribute('href'),'/weather');
   assert.equal(await stage.locator('.ww-scene-traveler').count(),0);
   const after=await stage.boundingBox();
   assert.equal(after.height,frame.height);
   assert.equal(after.width,frame.width);
   assert.equal(await journey.getByRole('button',{name:'Go to Currency',exact:true}).isEnabled(),true);
   if(width===390){
    await stage.screenshot({path:'test-reports/screenshots/quick-start-six-scenes-mobile.png'});
    await selectors.getByRole('button',{name:'Spend less',exact:true}).click();
    await stage.locator('.ww-whatif-scene img').evaluate(img=>img.decode());
    await journey.screenshot({path:'test-reports/screenshots/quick-start-picnic-mobile.png'});
   }
   await back.press('Enter');
   await dialogue.waitFor();
   assert.equal(await journey.getByRole('link',{name:'Open My Trip',exact:true}).getAttribute('href'),'/trip');
   assert.equal(await dialogue.evaluate(el=>el===document.activeElement),true);
   await dialogue.press('Enter');
   await tryWhatIf.click();
   await page.waitForURL('**/trip#trip-plans');
   await page.getByRole('region',{name:'Plan your first trip',exact:true}).waitFor();
   await page.close();
  }
 }finally{await browser.close();}
});

test('Pip stays off the overview map and appears only as decoration in the small tool-guide illustrations',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:820},reducedMotion:'reduce'});await installArtworkFixture(page);
  await page.goto(base+'/help?tool=what-if');
  const mapPip=page.locator('.ww-trail-overview .ww-painted-pip');
  await page.locator('.ww-trail-overview .ww-map-hiker').waitFor();
  assert.equal(await mapPip.count(),0,'the traveler on the overview map must stay unobstructed');
  const topics=page.getByRole('navigation',{name:'Guide topics'});
  const picture=page.locator('#guide-panel .ww-guide-art');
  for(const topic of await topics.getByRole('button').allTextContents()){
   await topics.getByRole('button',{name:topic,exact:true}).click();
   const pip=picture.locator('.ww-painted-pip');
   const [icon,frame]=await Promise.all([pip.boundingBox(),picture.boundingBox()]);
   assert.ok(icon&&frame&&icon.x>frame.x&&icon.x+icon.width<frame.x+frame.width&&icon.y>frame.y,'Pip is inside the small artwork');
   assert.ok(icon.width>=13&&icon.width<=17,'Pip remains small on the thumbnails');
   const sprite=await pip.evaluate(el=>[getComputedStyle(el).pointerEvents,getComputedStyle(el.querySelector(".ww-pip-body")).backgroundImage,el.querySelectorAll("img,svg").length]);
   assert.equal(sprite[0],'none');assert.match(sprite[1],/pip-storybook-blue\.webp/);assert.equal(sprite[2],0,'small diagrams use a decorative rendering of the shared mascot, not an interactive overlay');
  }
  await topics.getByRole('button',{name:'What If',exact:true}).click();
  fs.mkdirSync('test-reports/screenshots',{recursive:true});
  await picture.screenshot({path:'test-reports/screenshots/quick-start-small-pip.png'});
 }finally{await browser.close();}
});
