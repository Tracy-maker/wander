const assert=require('node:assert/strict');
const {test}=require('node:test');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
const day='2026-12-23';
const city={name:'Melbourne, Australia',country:'AU',zone:'Australia/Melbourne',lat:-37.8136,lng:144.9631};
for(const width of [390,1440])test('Editorial Agenda keeps calendar, event actions and nearby handoff at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:920},isMobile:width<600,hasTouch:width<600,reducedMotion:'reduce',timezoneId:city.zone});
 await page.clock.setFixedTime(new Date(day+'T02:00:00Z'));
 const rows=Array.from({length:8},(_,i)=>({id:'e'+i,title:['Gallery exhibition fixture','Evening music fixture','Community market fixture'][i]||'Scheduled event fixture '+i,start:day,end:day,cost:i===0?'free':i===1?'paid':'unknown',category:i===0?'Exhibition':i===1?'Live music':'Event',venue:'Melbourne fixture venue',address:'Example street',source:'Fixture calendar',url:'https://example.test/event/'+i,venueWebsite:'https://example.test/venue/'+i}));
 await page.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!==base.origin)return r.abort();
  if(u.pathname==='/api/events')return r.fulfill({json:{events:rows,sources:['Fixture calendar']}});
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
 await agenda.getByLabel('Filter events').selectOption('all');
 assert.equal(await list.getByRole('heading').count(),8);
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
