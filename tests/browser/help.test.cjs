const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');
test('Quick Start reveals one island only after arrival and folds it before travel',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1120,height:940},geolocation:{latitude:-31.9523,longitude:115.8613},permissions:['geolocation']});
  await page.goto(base);
  fs.mkdirSync('test-reports/screenshots',{recursive:true});
  const actions=page.locator('.ww-home-actions');
  const explore=actions.getByRole('link',{name:'Start Exploring',exact:true}), guide=actions.getByRole('link',{name:'Quick Start',exact:true});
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
  const journey=page.getByRole('region',{name:'The island trail'}),stops=journey.getByRole('navigation',{name:'Journey stops'});
  await journey.getByRole('heading',{name:'Start at the dock',exact:true}).waitFor();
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
  await journey.getByText('Walking to the next island…',{exact:true}).waitFor();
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
  await journey.getByRole('img',{name:/weather station/}).waitFor();
  assert.equal(await journey.locator('.ww-scene-field').count(),1);
  await journey.getByRole('button',{name:'Next stop'}).click();
  await journey.locator('.ww-scene-folding').waitFor();
  await journey.getByText('Walking to the next island…',{exact:true}).waitFor();
  assert.equal(await journey.locator('.ww-scene-field').count(),0);
  await journey.getByRole('heading',{name:'Explore what’s nearby',exact:true}).waitFor();
  await journey.getByRole('img',{name:/willow tree/}).waitFor();
  assert.equal((await journey.locator('.ww-story-eyebrow').textContent()).trim(),'Explore');
  await page.waitForFunction(()=>document.querySelector('img[src="/guide/willowmere-explore-integrated.webp"]')?.naturalWidth>0);
  await journey.getByRole('link',{name:'Show me how',exact:true}).click();
  await page.getByRole('heading',{name:'Find places near you',exact:true}).waitFor();
  const topics=page.getByRole('navigation',{name:'Guide topics'});
  assert.equal(await topics.getByRole('button',{name:'Agenda',exact:true}).count(),0);
  await page.locator('#guide-panel').getByText(/Use Stays for accommodation/).waitFor();
  assert.equal(await journey.getByRole('link',{name:'Open Explore',exact:true}).getAttribute('href'),'/attractions');
  assert.equal(await topics.getByRole('button',{name:'Food',exact:true}).count(),0);
  await journey.getByRole('button',{name:'Next stop'}).click();
  await journey.getByRole('heading',{name:'Check the agenda',exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelector('img[src="/guide/island-scene-agenda-integrated.webp"]')?.naturalWidth===768);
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
  const page=await browser.newPage({viewport:{width:1024,height:850}});
  await page.goto(base+'/help');
  const journey=page.getByRole('region',{name:'The island trail'});
  const picture=journey.locator('.ww-trail-stage'),visual=journey.locator('.ww-journey-visual'),story=journey.locator('.ww-journey-story');
  await journey.getByRole('button',{name:'Start the trail'}).waitFor();
  await page.evaluate(()=>document.fonts.ready);
  await page.waitForTimeout(300); // Allow initial font/layout stabilization before measuring geometry.
  // Quick Start now begins above the trail; distinguish viewport scrolling from layout movement.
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
  await journey.getByText('Walking to the next island…',{exact:true}).waitFor();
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
  const page=await browser.newPage();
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
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:900,height:900}});
  await page.goto(base+'/help');
  const journey=page.getByRole('region',{name:'The island trail'});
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
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:1120,height:900}});
  await page.goto(base+'/help');const journey=page.getByRole('region',{name:'The island trail'});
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
   assert.equal(await scene.locator('.ww-scene-traveler[aria-hidden="true"] .ww-hiker-pose:not([data-walking])').count(),isle==='My Trip'?1:0,'painted-in traveler never has a duplicate sprite; preserve the My Trip intro');
   assert.equal(await scene.locator('.ww-scene-traveler .ww-painted-pip').count(),1,'each large island painting has a tiny Pip');
   assert.equal(await scene.locator('img[alt=""]').count(),0,'the old separate traveler image is not rendered');
  }
 }finally{await browser.close()}
});

test('Pip takes a different clear flight path into each tool painting',async()=>{
 const browser=await chromium.launch({headless:true});
 const tools=[['Weather',-1,0],['Explore',1,0],['Agenda',0,-1],['Currency',-1,-1]];
 try{
  for(const width of [320,390,1120]){
   const page=await browser.newPage({viewport:{width,height:900}});
   await page.goto(base+'/help');
   const stops=page.getByRole('navigation',{name:'Journey stops'});
   const travelerPositions=new Set();
   const faceAreas={Weather:[.73,.38,.81,.49],Explore:[.63,.48,.71,.56],Agenda:[.33,.33,.39,.42],Currency:[.67,.34,.745,.44]};
   for(const [name,x,y] of tools){
    await stops.getByRole('button',{name,exact:true}).click();
    const target=page.getByRole('figure',{name:name+' illustration'}).locator('.ww-scene-traveler .ww-painted-pip');
    await target.waitFor();
    if(width===390){
     const sprite=await target.evaluate(el=>getComputedStyle(el.querySelector(".ww-pip-body")).backgroundImage);
     assert.match(sprite,/pip-storybook-blue\.webp/);
     await target.evaluate(async el=>{
      const image=new Image();image.src=getComputedStyle(el.querySelector(".ww-pip-body")).backgroundImage.slice(5,-2);await image.decode();
     });
    }
    const result=await target.evaluate((el,face)=>{
     const flight=el.getAnimations()[0];if(!flight)return null;
     const wings=[...el.querySelectorAll('.ww-pip-wing')];
     const wingMoves=wings.map(wing=>{
      const motion=wing.getAnimations()[0];
      if(!motion)return false;
      motion.pause();motion.currentTime=motion.effect.getTiming().delay;
      const start=getComputedStyle(wing).transform;
      motion.currentTime=motion.effect.getTiming().delay+motion.effect.getTiming().duration*.5;
      return getComputedStyle(wing).transform!==start;
     });
     const {duration}=flight.effect.getTiming();
     
     const frame=el.closest('.ww-scene-field').getBoundingClientRect();
     flight.pause();
     const samples=[0,.25,.5,.75,.99].map(t=>{
      flight.currentTime=duration*t;
      const {left,right,top,bottom}=el.getBoundingClientRect();
      const [x0,y0,x1,y1]=face;
      const clear=right<=frame.left+x0*frame.width||left>=frame.left+x1*frame.width||bottom<=frame.top+y0*frame.height||top>=frame.top+y1*frame.height;
      return {left,top,safe:left>=frame.left&&right<=frame.right&&top>=frame.top&&bottom<=frame.bottom&&clear};
     });
     flight.finish();
     const landed=el.getBoundingClientRect();
     return {samples,wingMoves,width:el.offsetWidth,travelerX:Math.round(100*(landed.left+landed.width/2-frame.left)/frame.width)};
    },faceAreas[name]);
    assert.ok(result,`${name} plays a flight when opened`);
    assert.deepEqual(result.wingMoves,[true,true],name+" flaps both wings separately from the flight path");
    travelerPositions.add(result.travelerX);
    assert.ok(result.width>=(width===1120?24:18)&&result.width<=30,`${name} stays in scale at ${width}px`);
    assert.ok(result.samples.every(sample=>sample.safe),`${name} stays inside the painting and clear of the girl’s face at ${width}px`);
    const dx=result.samples[0].left-result.samples.at(-1).left,dy=result.samples[0].top-result.samples.at(-1).top;
    assert.ok(x?Math.sign(dx)===x&&Math.abs(dx)>result.width:Math.abs(dx)<1,`${name} flies in along the expected horizontal direction`);
    if(y)assert.ok(dy<-result.width,`${name} descends visibly`);
   }
   assert.equal(travelerPositions.size,4,'Pip has its own distinct landing point in each scene');
   await page.emulateMedia({reducedMotion:'reduce'});
   await stops.getByRole('button',{name:'Weather',exact:true}).click();
   const still=page.getByRole('figure',{name:'Weather illustration'}).locator('.ww-painted-pip');
   await still.waitFor();assert.equal(await still.evaluate(el=>el.getAnimations({subtree:true}).length),0,'reduced motion simply shows Pip at the landing spot');
   await page.close();
  }
 }finally{await browser.close();}
});

test('My Trip recovers valid records and reflects an explicitly saved Pip draft immediately',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();
  const itineraryKey='wander.pip.itineraries.v1';
  const draft={destination:'Tokyo',currency:'JPY',budget:50000,days:[{items:[{title:'Visit a museum',time:'10:00'}]}]};
  await page.addInitScript(({key,draft})=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem(key,JSON.stringify([null,{id:'bad',days:[null]},{...draft,id:'existing',name:'Existing itinerary'}]));sessionStorage.setItem('seeded','1');}},{key:itineraryKey,draft});
  await page.route('**/api/travel-agent',route=>{const {question}=route.request().postDataJSON();return route.fulfill({json:question==='Plan a trip to Tokyo for 2 days with a JPY 8000 budget and museums.'?{answer:'Tokyo draft ready.',itinerary:draft}:{answer:'A later chat reply.'}});});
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
  await page.getByRole('link',{name:/^Tokyo, Japan · 1 days ·/}).waitFor();
  assert.equal(await page.getByRole('link',{name:/^Tokyo · 1 days ·/}).count(),1,'older trip remains unchanged');
  const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key))[0],itineraryKey);
  assert.equal(Object.hasOwn(saved,'conversation'),false,'freshly saved itineraries must not contain chat');
  await page.locator('a[href="/trip/pip/'+saved.id+'"]').click();
  await page.getByRole('region',{name:'Itinerary',exact:true}).waitFor();
  assert.equal(await page.getByText('View conversation with Pip',{exact:true}).count(),0);
  const previous=await page.getByRole('combobox',{name:'Itinerary day'}).locator('option').count();
  assert.equal(previous,1);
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
  const page=await browser.newPage();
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
  const page=await browser.newPage();let agentRequests=0;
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
  const page=await browser.newPage({viewport:{width:390,height:840}});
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
  const page=await browser.newPage();
  for(const [width,year] of [[390,2026],[1280,2028]]){
   await page.clock.setFixedTime(new Date(year,5,15,12));
   await page.setViewportSize({width,height:840});await page.goto(base);
   const footer=page.getByRole('contentinfo'),nav=footer.getByRole('navigation',{name:'Travel tools'}),support=footer.getByRole('navigation',{name:'Help and policies'});
   assert.deepEqual(await nav.getByRole('link').allTextContents(),['Explore','My Trip']);
   assert.deepEqual(await support.getByRole('link').allTextContents(),['Quick start','Data Privacy Notice','Report a security issue']);
   const tagline=footer.getByText(width<=640?'Plan trips and track spending.':'Plan your days and keep track of what you spend.',{exact:true});
   await tagline.waitFor();
   assert.equal(await tagline.evaluate(el=>{const r=document.createRange();r.selectNodeContents(el);return r.getClientRects().length;}),1,'the visible tagline fits one line');
   await footer.getByText(`© ${year} WanderWhiz. All rights reserved.`,{exact:true}).waitFor();
   const {releaseVersion,releaseLabel}=require('../../src/app/release.ts');
   const beta=/^(\d+\.\d+)\.\d+-beta\.(\d+)$/.exec(releaseVersion);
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
   await support.getByRole('link',{name:'Data Privacy Notice',exact:true}).click();
   await page.waitForURL('**/privacy');
   assert.equal(await version.textContent(),versionText,'the release number is the same on other pages');
   assert.equal(await footer.getByText(/my own travel experiences/).count(),0);
   assert.equal(await footer.getByRole('link',{name:/Feedback on GitHub/i}).count(),0);
   assert.match(await footer.getByRole('link',{name:'Report a security issue',exact:true}).getAttribute('href'),/\/SECURITY\.md$/);
   await footer.getByRole('link',{name:/Open-Meteo/}).waitFor();
   await footer.getByRole('link',{name:/OpenStreetMap/}).waitFor();
   const sizes=await footer.locator('strong,p,a').evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).fontSize));
   assert.equal(new Set(sizes).size,1);
   assert.ok(await footer.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  }
 }finally{await browser.close();}
});

test('Quick Start offers a direct tool guide without starting the trail',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.goto(base+'/help');
  await page.getByRole('button',{name:'Skip to the tool guide'}).click();
  await page.getByRole('navigation',{name:'Guide topics'}).getByRole('button',{name:'Explore',exact:true}).click();
  await page.getByText(/Choose Sightseeing, Food & Drink, Stays, Transport or Travel Essentials/).waitFor();
  assert.equal(await page.getByRole('link',{name:'Open Explore',exact:true}).getAttribute('href'),'/attractions');
  assert.equal(await page.getByRole('navigation',{name:'Guide topics'}).getByRole('button',{name:'Food',exact:true}).count(),0);
  assert.equal(await page.locator('.ww-scene-field').count(),0);
  assert.equal(await page.locator('#guide-tools').evaluate(el=>el.open),true);
  await page.getByRole('heading',{name:'Start at the dock'}).waitFor();
 }finally{await browser.close();}
});

test('My Trip opens Pip directly into planning without an extra send',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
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
  const page=await browser.newPage({viewport:{width:1120,height:900},reducedMotion:'reduce'});
  await page.goto(base+'/help');
  const trail=page.getByRole('region',{name:'The island trail'});
  const cove=trail.getByRole('button',{name:'Open the Currency stop'});
  const stops=trail.getByRole('navigation',{name:'Journey stops'}).getByRole('button');
  await cove.waitFor(); // The guide loads after the page shell.
  assert.deepEqual(await stops.locator('.ww-stop-name').allTextContents(),['Weather','Explore','Agenda','My Trip','Currency']);
  await page.waitForFunction(()=>document.querySelector('.ww-coin-island-paint')?.naturalWidth>0);
  for(const width of [1120,390,320]){
   await page.setViewportSize({width,height:900});
   const map=await trail.locator('.ww-trail-stage').boundingBox();
   const booth=await cove.boundingBox();
   assert.ok(map&&booth&&booth.width>=44&&booth.height>=44);
   assert.ok(booth.x>=map.x&&booth.y>=map.y&&booth.x+booth.width<=map.x+map.width&&booth.y+booth.height<=map.y+map.height);
  }
  assert.equal(await cove.locator('span').evaluate(el=>getComputedStyle(el).opacity),'0');
  await cove.click();
  await trail.getByRole('heading',{name:'Check exchange rates'}).waitFor();
  const painting=trail.getByRole('img',{name:/island exchange house/});
  await painting.waitFor();
  assert.equal(await painting.getAttribute('src'),'/guide/coin-cove-arrival-integrated.webp');
  await painting.evaluate(img=>img.decode());
  assert.equal(await stops.count(),5);
  await page.getByRole('link',{name:'Open Currency converter'}).click();
  await page.waitForURL('**/currency');
 }finally{await browser.close();}
});

test('Quick Start explains the current trip workflow and local data without promising automatic sync',async t=>{
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:320,height:850},reducedMotion:'reduce'});
 await page.goto(base+'/help');
 const trail=page.getByRole('region',{name:'The island trail'});
 await trail.getByRole('button',{name:'Skip to the tool guide',exact:true}).waitFor();
 assert.deepEqual(await trail.locator('.ww-journey-stops .ww-stop-name').allTextContents(),['Weather','Explore','Agenda','My Trip','Currency']);
 await trail.getByRole('button',{name:'Skip to the tool guide',exact:true}).click();
 const nav=page.getByRole('navigation',{name:'Guide topics'});
 const panel=page.locator('#guide-panel');
 await nav.getByRole('button',{name:'My Trip',exact:true}).click();
 await panel.getByText(/Free \/ no spending planned/).waitFor();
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
  const page=await browser.newPage({viewport:{width:390,height:840}});
  let requests=0;
  await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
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
   const page=await browser.newPage({viewport:{width,height:820},reducedMotion:width===1120?'no-preference':'reduce'});
   await page.goto(base+'/help');
   const guide=page.getByRole('region',{name:'How it works'});
   assert.equal(await guide.getByRole('heading',{name:'Try What If',exact:true}).count(),0);
   const journey=page.getByRole('region',{name:'The island trail'});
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
   const pip=stage.locator('.ww-scene-traveler[aria-hidden="true"] .ww-painted-pip');
   const landings=new Set();
   const faceAreas={'Bad weather':[.12,.42,.22,.54],'Sleep more':[.32,.36,.43,.48],'Walk less':[.31,.32,.39,.40],'Spend less':[.34,.43,.43,.55],'Less time':[.64,.34,.73,.44],'Skip a stop':[.55,.46,.67,.59]};
   const checkPaintedPip=async(sceneLabel)=>{
    assert.equal(await pip.count(),1);
    const size=await pip.evaluate(el=>el.offsetWidth);
    const [min,max]=!sceneLabel?[13,20]:sceneLabel==='Walk less'?[18,30]:[21,42];
    assert.ok(size>=min&&size<=max,`Pip reads clearly and stays in scale on ${sceneLabel??'My Trip'} at ${width}px (${size}px)`);
    const placement=await pip.evaluate((el,paintedFace)=>{
     const frame=el.closest('.ww-scene-field').getBoundingClientRect();
     const controls=el.closest('.ww-scene-field').querySelector('.ww-scene-choices')?.getBoundingClientRect();
     const face=el.closest('.ww-scene-field').querySelector('.ww-my-trip-traveler-art')?.getBoundingClientRect();
     const flight=el.getAnimations()[0];
     const wings=[...el.querySelectorAll('.ww-pip-wing')];
     const safe=()=>{
      const r=el.getBoundingClientRect();
      const clear=!paintedFace||r.right<=frame.left+paintedFace[0]*frame.width||r.left>=frame.left+paintedFace[2]*frame.width||r.bottom<=frame.top+paintedFace[1]*frame.height||r.top>=frame.top+paintedFace[3]*frame.height;
      return r.left>=frame.left-1&&r.right<=frame.right+1&&r.top>=frame.top-1&&r.bottom<=(controls?.top??frame.bottom)+1&&clear;
     };
     const samples=[];
     if(flight){flight.pause();const duration=flight.effect.getTiming().duration;for(const f of [0,.25,.5,.75,1]){flight.currentTime=duration*f;samples.push(safe());}flight.finish();}
     for(const wing of wings)wing.getAnimations()[0]?.finish();
     const r=el.getBoundingClientRect();
     return {safe:samples.every(Boolean)&&safe(),rest:el.dataset.perch,folded:wings.every(w=>getComputedStyle(w).transform!=='none'),
      x:Math.round(100*(r.left+r.width/2-frame.left)/frame.width),
      y:Math.round(100*(r.bottom-frame.top)/frame.height),pointer:getComputedStyle(el).pointerEvents,
      animated:Boolean(flight),baseFaceClear:!face||r.right<=face.left||r.left>=face.right||r.bottom<=face.top};
    },sceneLabel?faceAreas[sceneLabel]:null);
    assert.ok(placement.safe,'Pip stays in the artwork, clear of the painted face and controls throughout its flight');
    assert.equal(placement.pointer,'none','Pip never obstructs interaction');
    assert.equal(placement.animated,width===1120,'reduced motion uses the stationary final position');
    if(!sceneLabel){assert.ok(placement.baseFaceClear,'the original My Trip traveler is unobstructed');return;}
    const expectedRest={'Bad weather':'suitcase','Sleep more':'table edge','Walk less':'bridge railing','Less time':'stone ledge','Skip a stop':'branch'};
    assert.equal(placement.rest,expectedRest[sceneLabel]);
    if(placement.rest)assert.ok(placement.folded,'resting Pip folds both wings');
    landings.add(placement.x+','+placement.y);
   };
   await checkPaintedPip();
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
    assert.equal(await stage.locator('.ww-whatif-scene .ww-hiker-pose').count(),0,'all six What If figures are part of the painting, without a duplicate sprite');
    await checkPaintedPip(label);
    paths.add(await stage.locator('.ww-whatif-scene img').evaluate(async img=>{await img.decode();return img.getAttribute('src');}));
    if(label==='Skip a stop'&&width!==320)await stage.screenshot({path:`test-reports/screenshots/quick-start-woodland-pip-${width}.png`,animations:'disabled'});
   }
   assert.equal(landings.size,6,'all six scenes use different nearby resting or hovering positions');
   assert.deepEqual([...paths],[
    '/guide/what-if-bad-weather-bench.webp','/guide/what-if-courtyard-breakfast-seated.webp',
    '/guide/what-if-riverside-footbridge-integrated.webp','/guide/what-if-market-picnic-seated.webp',
    '/guide/what-if-hill-town-watch.webp','/guide/what-if-woodland-map.webp',
   ],'the six What If scenes each open their own setting');
   await selectors.getByRole('button',{name:'Bad weather',exact:true}).click();
   assert.equal(await card.getByRole('link',{name:'Check the weather',exact:true}).getAttribute('href'),'/weather');
   assert.equal(await stage.locator('.ww-scene-traveler').count(),1);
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
  const page=await browser.newPage({viewport:{width:390,height:820},reducedMotion:'reduce'});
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
   assert.equal(sprite[0],'none');assert.match(sprite[1],/pip-storybook-blue\.webp/);assert.equal(sprite[2],0,'illustrations use painted Pip, not the button icon');
  }
  await topics.getByRole('button',{name:'What If',exact:true}).click();
  fs.mkdirSync('test-reports/screenshots',{recursive:true});
  await picture.screenshot({path:'test-reports/screenshots/quick-start-small-pip.png'});
 }finally{await browser.close();}
});
