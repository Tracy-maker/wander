const assert=require('node:assert/strict');
const {test}=require('node:test');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
const day='2026-12-23';
const city={name:'Melbourne, Australia',country:'AU',zone:'Australia/Melbourne',lat:-37.8136,lng:144.9631};
for(const width of [320,390,1440])test('Editorial Agenda keeps calendar, event actions and nearby handoff at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:920},isMobile:width<600,hasTouch:width<600,reducedMotion:'reduce',timezoneId:city.zone});
 await page.clock.setFixedTime(new Date(day+'T02:00:00Z'));
 const rows=Array.from({length:8},(_,i)=>({id:'e'+i,title:['Gallery exhibition fixture','Evening music fixture','Community market fixture'][i]||'Scheduled event fixture '+i,start:day,end:day,cost:i===0?'free':i===1?'paid':'unknown',category:i===0?'Exhibition':i===1?'Live music':i===2?'Community market and local cultural experiences':'Event',venue:'Melbourne fixture venue',address:'Example street',source:'Fixture calendar',url:'https://example.test/event/'+i,venueWebsite:'https://example.test/venue/'+i}));
 rows.push(...[
  {id:'next-music',title:'Next day music fixture',category:'Live music',start:'2026-12-24',end:'2026-12-24',cost:'paid'},
  {id:'next-market',title:'Next day market fixture',category:'Market',start:'2026-12-24',end:'2026-12-24',cost:'free'},
  {id:'later-market',title:'Later market fixture',category:'Market',start:'2026-12-26',end:'2026-12-26',cost:'free'},
 ].map(row=>({...row,venue:'Melbourne fixture venue',source:'Fixture calendar',url:'https://example.test/'+row.id})));
 const eventCalls=[];
 await page.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!==base.origin)return r.abort();
  if(u.pathname==='/api/events'){eventCalls.push(u.search);return r.fulfill({json:{events:rows,sources:['Fixture calendar']}});}
  if(u.pathname==='/api/city-guide'){
   if(u.searchParams.get('mode')==='nearby')return r.fulfill({json:{cities:[]}});
   return r.fulfill({json:{places:[{id:'fixture-sight',name:'Nearby attraction fixture',latitude:Number(u.searchParams.get('lat')),longitude:Number(u.searchParams.get('lng')),kind:'museum',source:'Fixture'}]}});
  }
  if(u.pathname.startsWith('/api/'))return r.fulfill({json:{}});
  return r.continue();
 });
 await page.addInitScript(city=>localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({primary:city,manual:true})),city);
 await page.goto(base.origin+'/events');
 const calendar=page.getByRole('region',{name:'Travel city monthly events calendar'});
 const agenda=calendar.getByRole('region',{name:'Selected day events'}),list=agenda.locator('.ww-month-agenda-list');
 await list.getByRole('heading',{name:'Gallery exhibition fixture'}).waitFor();
 // Calendar dates carry meaning, but event rows need no decorative ranking.
 assert.equal(await list.locator(':scope > li').first().evaluate(el=>getComputedStyle(el,'::before').content),'none');
 for(const control of [page.getByRole('button',{name:'Find city',exact:true}),page.getByRole('button',{name:'Current location',exact:true})])assert.ok(await control.evaluate(el=>el.getBoundingClientRect().height>=44&&getComputedStyle(el).borderRadius==='9px'));
 if(process.env.CONSISTENCY_SCREENSHOTS)await page.screenshot({path:process.env.CONSISTENCY_SCREENSHOTS+'/agenda-'+width+'.png',fullPage:true,animations:'disabled'});

 assert.equal(await agenda.locator('.ww-agenda-day-number').textContent(),'23');
 assert.equal(await calendar.getByRole('heading',{name:'Melbourne, Australia · December 2026'}).count(),1);
 assert.equal(await agenda.getByRole('heading',{name:'Today',exact:true}).count(),1);
 assert.equal(await calendar.getByRole('button',{name:/^2026-12-25 ·.*Christmas Day/}).count(),1);
 const dayBtn=calendar.getByRole('button',{name:/^2026-12-23 ·/});
 assert.equal(await dayBtn.getAttribute('aria-pressed'),'true');
 const first=list.locator('article').first();
 assert.equal(await first.getByRole('link',{name:'Visit website'}).getAttribute('href'),'https://example.test/venue/0');
 assert.match(await first.getByRole('link',{name:'Directions'}).getAttribute('href'),/^https:\/\/www\.google\.com\/maps\/dir\//);
 assert.equal(await first.getByRole('button',{name:'Save Gallery exhibition fixture'}).isVisible(),true);
 await first.getByRole('button',{name:'Details for Gallery exhibition fixture'}).click();
 await first.getByText('Listing source: Fixture calendar').waitFor();
 await first.getByRole('button',{name:'Details for Gallery exhibition fixture'}).click();
 await agenda.getByLabel('Filter events').selectOption('paid');
 assert.equal(await list.getByRole('heading').count(),1);
 const duringFilter=eventCalls.length;
 const category=agenda.getByLabel('Daily event category');
 await category.selectOption('Live music');
 await list.getByRole('heading',{name:'Evening music fixture'}).waitFor();
 assert.equal(await list.getByRole('heading').count(),1);
 await agenda.getByLabel('Filter events').selectOption('free');
 await agenda.getByText('No listings match these filters.').waitFor();
 await agenda.getByLabel('Filter events').selectOption('all');
 await list.getByRole('heading',{name:'Evening music fixture'}).waitFor();
 assert.equal(await list.getByRole('heading').count(),1);
 await calendar.getByRole('button',{name:/^2026-12-24 ·/}).click();
 await list.getByRole('heading',{name:'Next day music fixture'}).waitFor();
 assert.equal(await category.inputValue(),'Live music');
 assert.equal(await list.getByRole('heading').count(),1);
 await calendar.getByRole('button',{name:/^2026-12-26 ·/}).click();
 await list.getByRole('heading',{name:'Later market fixture'}).waitFor();
 assert.equal(await category.count(),0);
 await calendar.getByRole('button',{name:/^2026-12-23 ·/}).click();
 await list.getByRole('heading',{name:'Gallery exhibition fixture'}).waitFor();
 assert.equal(await category.inputValue(),'');
 assert.equal(await list.getByRole('heading').count(),8);
 assert.equal(eventCalls.length,duringFilter,'local category/admission and same-month day browsing must not refetch event listings');
 await calendar.getByRole('button',{name:/^2026-12-25 ·/}).click();
 await agenda.getByRole('heading',{name:'Christmas Day',exact:true}).waitFor();
 assert.equal(await agenda.locator('.ww-agenda-day-number').textContent(),'25');
 await calendar.getByRole('button',{name:'Back to today'}).click();
 await list.getByRole('heading',{name:'Gallery exhibition fixture'}).waitFor();
 const nearby=page.getByRole('complementary',{name:/Nearby City attractions/i});
 await nearby.getByRole('combobox',{name:'Nearby city'}).waitFor();
 assert.equal(await nearby.getByRole('combobox',{name:'What to see'}).count(),1);
 assert.equal(await calendar.getByRole('link',{name:/Find a stay near/}).count(),1);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(process.env.AGENDA_EDITORIAL_SCREENSHOTS){
  await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0)});
  await page.screenshot({path:process.env.AGENDA_EDITORIAL_SCREENSHOTS+'/editorial-'+width+'.png',fullPage:true,animations:'disabled'});
 }
});
