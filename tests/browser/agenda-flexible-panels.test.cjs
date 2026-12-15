const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
const day='2026-12-16',fewDay='2026-12-17';
const children=(list)=>list.locator(':scope > li');
for(const width of [320,390,768,1024,1440,1920])test('Agenda reflows and keeps date switching, panel access and accordion lazy at '+width,async t=>{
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
  assert.equal(await scroller.evaluate(el=>getComputedStyle(el).overflowY),'visible');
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
 const city=nearby.getByRole('button',{name:/^Kamakura/});
 const first=nearby.getByRole('button',{name:/^Yokohama/});
 assert.equal(await city.getAttribute('aria-expanded'),'false');
 assert.equal(await first.getAttribute('aria-expanded'),'true');
 assert.ok(!queries.some(([mode,name])=>mode==='attractions'&&name==='Kamakura'),'collapsed city does not prefetch its places');
 await city.focus();await city.press('Enter');
 await nearby.getByRole('heading',{name:'Kamakura attraction 6',exact:true}).waitFor();
 assert.equal(await first.getAttribute('aria-expanded'),'false');
 const nearbyScroller=nearby.getByRole('region',{name:'Sightseeing in Kamakura',exact:true});
 const links=nearby.getByRole('navigation',{name:'More in Kamakura'});
 assert.match(await links.getByRole('link',{name:'Agenda'}).getAttribute('href'),new RegExp('date='+fewDay));
 assert.match(await links.getByRole('link',{name:'Food & Drink'}).getAttribute('href'),/view=food/);
 assert.match(await links.getByRole('link',{name:'Stays'}).getAttribute('href'),/category=lodging/);
 if(width>=851){
  await nearbyScroller.focus();await nearbyScroller.press('End');
  await page.waitForFunction(()=>document.activeElement.scrollTop>0);
 }else assert.equal(await nearbyScroller.evaluate(el=>getComputedStyle(el).overflowY),'visible');
 await city.click();
 assert.equal(await nearbyScroller.count(),0);
 await calendar.getByRole('button',{name:new RegExp('^'+day+' ·')}).click();
 await page.evaluate(()=>document.documentElement.style.fontSize='200%');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await listing.getByRole('heading',{name:/^Very long verified event title/}).scrollIntoViewIfNeeded();
 assert.ok(await listing.getByRole('heading',{name:/^Very long verified event title/}).isVisible());
 if(process.env.AGENDA_PANEL_SCREENSHOTS){
  await page.evaluate(()=>document.documentElement.style.fontSize='100%');
  await calendar.getByRole('button',{name:new RegExp('^'+fewDay+' ·')}).click();
  await calendar.getByRole('button',{name:new RegExp('^'+day+' ·')}).click();
  await city.click();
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
