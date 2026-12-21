const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
const day='2026-12-16',fewDay='2026-12-17';
const children=(list)=>list.locator(':scope > li');
for(const width of [320,375,390,430,768,1024,1280,1440,1920])test('Agenda reflows and keeps date switching, panel access and nearby city filters at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:920},isMobile:width<600,hasTouch:width<600,reducedMotion:'reduce',timezoneId:'Asia/Tokyo'});
 await page.clock.setFixedTime(new Date(day+'T02:00:00Z'));
 const queries=[];
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin!==base.origin)return route.abort();
  if(u.pathname==='/api/events'){
   const rows=Array.from({length:14},(_,index)=>({id:'event-'+index,title:index===12?'Very long verified event title with an extended name that remains readable while scrolling the full cards':'Event fixture '+index,start:day,end:day,cost:index%2?'paid':'free',venue:'Fixture venue',source:'Fixture source',url:'https://example.test/e/'+index}));
   rows.push({...rows[0],title:'Only listing on the following day',id:'few',start:fewDay,end:fewDay});
   return route.fulfill({json:{events:rows,sources:['Fixture source']}});
  }
  if(u.pathname==='/api/city-guide'){
   const mode=u.searchParams.get('mode'),city=u.searchParams.get('city')||'';
   queries.push([mode,city]);
   if(mode==='nearby')return route.fulfill({json:{cities:[]}});
   const latitude=Number(u.searchParams.get('lat')),longitude=Number(u.searchParams.get('lng'));
   return route.fulfill({json:{places:Array.from({length:7},(_,i)=>({id:city+i,name:city+' attraction '+i,latitude,longitude,kind:'museum',source:'Fixture'}))}});
  }
  return route.continue();
 });
 await page.goto(base.origin+'/events?destination=Tokyo%2C+Japan&lat=35.6762&lng=139.6503&date='+day);
 const calendar=page.getByRole('region',{name:'Travel city monthly events calendar'});
 const scroller=calendar.getByRole('region',{name:'Calendar day listings'});
 const listing=scroller.locator('.ww-month-agenda-list');
 const left=calendar.locator('.ww-month-left'),right=calendar.getByRole('region',{name:'Selected day events'});
 const nearby=page.getByRole('complementary',{name:'NEARBY CITY attractions'});
 await listing.getByRole('heading',{name:'Event fixture 0',exact:true}).waitFor();
 assert.equal(await children(listing).count(),14);
 assert.equal(await calendar.getByRole('navigation',{name:'Daily event pages'}).count(),0);
 const leftBefore=await left.boundingBox(),rightBefore=await right.boundingBox(),nearBefore=await nearby.boundingBox();
 if(width>=851){
  assert.ok(Math.abs(leftBefore.y-rightBefore.y)<2&&Math.abs(leftBefore.height-rightBefore.height)<2,'calendar gives the events panel a stable top and bottom');
  await scroller.getAttribute('tabindex');
  await scroller.focus();await scroller.press('End');
  await page.waitForFunction(()=>document.activeElement.scrollTop>0);
  const capped=await scroller.evaluate(el=>({height:el.clientHeight,content:el.scrollHeight,scrollbar:getComputedStyle(el).scrollbarWidth}));
  assert.equal(capped.scrollbar,'none');assert.ok(capped.height<capped.content);
  const third=children(listing).nth(2),fourth=children(listing).nth(3);
  await scroller.press('Home');await page.waitForFunction(()=>document.activeElement.scrollTop===0);
  const [s,three,four]=await Promise.all([scroller.boundingBox(),third.boundingBox(),fourth.boundingBox()]);
  assert.ok(three.y+three.height<=s.y+s.height+1&&four.y>=s.y+s.height-1,'initial viewport contains three complete compact cards');
  const ext=await scroller.boundingBox();
  await page.mouse.move(ext.x+ext.width/2,ext.y+ext.height/2);
  const y=await page.evaluate(()=>scrollY);
  await page.mouse.wheel(0,250);
  await page.waitForFunction(()=>document.activeElement.scrollTop>0);
  assert.equal(await page.evaluate(()=>scrollY),y,'wheel scroll does not shift the main page when events can scroll');

 }else{
  await scroller.locator("..").getByText("Scroll to see more").waitFor();
  assert.ok(await scroller.evaluate(el=>el.scrollHeight>el.clientHeight+10));
  await scroller.press("End");
  await page.waitForFunction(()=>document.activeElement.scrollTop>0);
 }
 await listing.getByRole('heading',{name:'Event fixture 13',exact:true}).scrollIntoViewIfNeeded();
 await calendar.getByRole('button',{name:new RegExp('^'+fewDay+' ·')}).click();
 await listing.getByRole('heading',{name:'Only listing on the following day'}).waitFor();
 assert.equal(await children(listing).count(),1);
 assert.equal(await scroller.evaluate(el=>el.scrollTop),0);
 if(width>=851){
  const l=await left.boundingBox(),r=await right.boundingBox(),n=await nearby.boundingBox();
  assert.ok(Math.abs(l.height-leftBefore.height)<2&&Math.abs(r.height-rightBefore.height)<2&&Math.abs(n.y-nearBefore.y)<2);
 }
 const city=nearby.getByRole('combobox',{name:'Nearby city',exact:true});
 const kamakura=await city.getByRole('option',{name:/^Kamakura/}).getAttribute('value');
 assert.match(await city.inputValue(),/:Yokohama:/);
 assert.ok(!queries.some(([mode,name])=>mode==='attractions'&&name==='Kamakura'),'unselected city does not prefetch its places');
 await city.selectOption(kamakura);
 const panel=nearby.getByRole('region',{name:'Sightseeing in Kamakura',exact:true});
 await panel.getByRole('heading',{name:'Kamakura attraction 6',exact:true}).waitFor();
 assert.equal(await nearby.getByRole('region',{name:'Sightseeing in Yokohama',exact:true}).count(),0);
 const cityCards=panel.getByRole('region',{name:'Sightseeing cards',exact:true});
 await cityCards.waitFor();
 await nearby.getByText('Scroll to see more').waitFor();
 assert.equal(await nearby.getByText('What to see',{exact:true}).count(),0);
 assert.equal(await nearby.getByText('Nearby City',{exact:true}).count(),1,'the section heading is the only visible Nearby City label');
 const windowShape=await cityCards.evaluate(el=>{
  const view=el.getBoundingClientRect(),cards=Array.from(el.querySelectorAll('[data-scroll-item]'),item=>item.getBoundingClientRect());
  return {hideThumb:getComputedStyle(el).scrollbarWidth,position:el.scrollTop,two:cards[1].bottom<=view.bottom+1,three:cards[2].top>=view.bottom-1};
 });
 assert.deepEqual(windowShape,{hideThumb:'none',position:0,two:true,three:true});
 await cityCards.focus();
 await cityCards.press('End');
 await page.waitForFunction(()=>document.activeElement.scrollTop>0);
 assert.equal(await nearby.getByRole('link',{name:/^(All food listings|City calendar|All stays)$/}).count(),0);
 await panel.getByRole('heading',{name:'Kamakura attraction 6',exact:true}).scrollIntoViewIfNeeded();
 assert.match(await city.inputValue(),/:Kamakura:/);
 await calendar.getByRole('button',{name:new RegExp('^'+day+' ·')}).click();
 await page.evaluate(()=>document.documentElement.style.fontSize='200%');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await listing.getByRole('heading',{name:/^Very long verified event title/}).scrollIntoViewIfNeeded();
 assert.ok(await listing.getByRole('heading',{name:/^Very long verified event title/}).isVisible());
 if(process.env.AGENDA_PANEL_SCREENSHOTS){
  await page.evaluate(()=>document.documentElement.style.fontSize='100%');
  await calendar.getByRole('button',{name:new RegExp('^'+fewDay+' ·')}).click();
  await calendar.getByRole('button',{name:new RegExp('^'+day+' ·')}).click();
  await nearby.getByRole('heading',{name:'Kamakura attraction 0',exact:true}).waitFor();
  await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0);});
  await page.screenshot({path:process.env.AGENDA_PANEL_SCREENSHOTS+'/agenda-'+width+'.png',fullPage:true,animations:'disabled'});
 }
});

test('Agenda keeps the Pip launcher without showing an automatic greeting over event controls',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 await page.clock.install({time:new Date(day+'T02:00:00Z')});
 await page.route('**/*',route=>new URL(route.request().url()).origin===base.origin?route.continue():route.abort());
 await page.goto(base.origin+'/events');
 const launcher=page.getByRole('button',{name:'Ask Pip',exact:true});
 await launcher.waitFor();
 await page.clock.fastForward(3500);
 assert.equal(await page.getByRole('complementary',{name:"Pip's little hello"}).count(),0);
 await launcher.click();
 await page.getByRole('complementary',{name:'Pip travel assistant'}).waitFor();
});

for(const width of [390,1440])test('Nearby City loads and caches only the selected city and category at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:930},isMobile:width===390,hasTouch:width===390,timezoneId:'Asia/Tokyo'});
 await page.clock.setFixedTime(new Date(day+'T02:00:00Z'));
 page.setDefaultTimeout(6000);
 const requests=[];
 let failedLodging=true;
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url()),q=u.searchParams;
  if(u.origin!==base.origin)return route.abort();
  if(u.pathname==='/api/city-guide')return route.fulfill({json:{[q.get('mode')==='nearby'?'cities':'places']:[]}});
  if(u.pathname==='/api/discover'){
   const lodging=q.get('category')==='lodging';
   requests.push({category:lodging?'lodging':'food',city:q.get('city'),lat:Number(q.get('lat')),lng:Number(q.get('lng')),radius:q.get('radius')});
   if(lodging&&failedLodging){failedLodging=false;return route.fulfill({status:503,json:{}});}
   const latitude=Number(q.get('lat')),longitude=Number(q.get('lng'));
   const places=Array.from({length:4},(_,i)=>({id:'pl'+i,name:(lodging?'Verified hotel ':'Verified café ')+i,latitude,longitude,kind:lodging?'hotel':'cafe',source:'Fixture'}));
   return route.fulfill({json:{places:[...places,{...places[0],id:'out-of-area',name:'Far away place',latitude:51}]}});
  }
  if(u.pathname==='/api/events'){
   if(q.get('city')!=='Kamakura')return route.fulfill({json:{events:[]}});
   const from=q.get('from');
   requests.push({category:'events',from,to:q.get('to')});
   const draft={id:'event',title:'Current date verified event',start:day,end:day,venue:'Kamakura Hall',latitude:35.320,longitude:139.550,url:'https://example.test/event',source:'Fixture organiser'};
   return route.fulfill({json:{events:[draft,{...draft,id:'far',title:'Out of area event',latitude:51,url:'https://example.test/far'},{...draft,id:'unknown',title:'Unverified event',source:''}],coverage:'single-source'}});
  }
  if(u.pathname.startsWith('/api/'))return route.fulfill({json:{}});
  return route.continue();
 });
 await page.goto(base.origin+'/events?destination=Tokyo%2C+Japan&lat=35.6762&lng=139.6503&date='+day);
 const nearby=page.getByRole('complementary',{name:'NEARBY CITY attractions'});
 const city=nearby.getByRole('combobox',{name:'Nearby city',exact:true});
 await city.selectOption(await city.getByRole('option',{name:/^Kamakura/}).getAttribute('value'));
 const types=nearby.getByRole('combobox',{name:'What to see',exact:true});
 const choose=label=>types.selectOption({label});
 await types.focus();
 assert.equal(requests.length,0,'focusing the category does not fetch optional listings');
 await choose('Food & Drink');
 assert.equal(await types.evaluate(el=>el===document.activeElement),true);
 const panel=nearby.getByRole('region',{name:'Food & Drink in Kamakura'});
 await panel.getByRole('heading',{name:'Verified café 0',exact:true}).waitFor();
 assert.equal(await panel.getByRole('heading',{name:'Far away place'}).count(),0);
 await panel.getByText('Scroll to see more').waitFor();
 assert.equal(await panel.getByRole('region',{name:'Food & Drink cards'}).evaluate(el=>getComputedStyle(el).overflowY),'auto');
 await choose('Events');
 const localEvents=nearby.getByRole('region',{name:'Events in Kamakura'});
 await localEvents.getByRole('heading',{name:'Current date verified event'}).waitFor();
 assert.equal(await localEvents.getByRole('heading').count(),1);
 assert.equal(await localEvents.getByText('Scroll to see more').count(),0);
 assert.deepEqual(requests[1],{category:'events',from:day,to:day});
 await choose('Stays');
 const stays=nearby.getByRole('region',{name:'Stays in Kamakura'});
 await stays.getByText('Stays listings are temporarily unavailable.').waitFor();
 await stays.getByRole('button',{name:'Retry'}).click();
 await stays.getByRole('heading',{name:'Verified hotel 0',exact:true}).waitFor();
 assert.ok(requests.slice(2).every(q=>q.city==='Kamakura'&&q.radius==='3'));
 await choose('Food & Drink');
 await panel.getByRole('heading',{name:'Verified café 0',exact:true}).waitFor();
 assert.equal(requests.filter(q=>q.category==='food').length,1);
 await choose('Events');
 await localEvents.getByRole('heading',{name:'Current date verified event'}).waitFor();
 await page.getByRole('button',{name:new RegExp('^'+fewDay+' ·')}).click();
 await localEvents.getByText('No verified events found for this date in the sources checked.').waitFor();
 assert.deepEqual(requests.at(-1),{category:'events',from:fewDay,to:fewDay});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(process.env.AGENDA_PANEL_SCREENSHOTS){
  await choose('Food & Drink');
  await panel.getByRole('heading',{name:'Verified café 0',exact:true}).waitFor();
  await panel.getByText('Scroll to see more').waitFor();
  await types.evaluate(node=>node.scrollIntoView({block:'start'}));
  await page.evaluate(()=>{window.scrollBy(0,-160);document.activeElement?.blur();});
  await page.screenshot({path:process.env.AGENDA_PANEL_SCREENSHOTS+'/agenda-nearby-filters-'+width+'.png',animations:'disabled'});
 }
});
