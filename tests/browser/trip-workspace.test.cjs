const {seedRouteLayoutFixture}=require('./seed-route-layout-fixture.cjs');
const {openPlanPage,addStop,openMenu}=require('./my-plan-navigation.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
const origin=new URL(base).origin;
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required');
const day='2026-12-12';
const fixtureKeys=['wander.pip.itineraries.v1','wanderwhiz.trip.v1','wander.trip.lifecycle.v1.pip-fixture'];
for(const width of [320,390,768,1280]){
 test('per-trip workspace preserves day, ledger, stage and isolation at '+width,async t=>{
  const browser=await chromium.launch();t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width,height:820},isMobile:width<500,hasTouch:width<500,reducedMotion:'reduce'});
  await page.clock.setFixedTime(new Date('2026-12-16T02:00:00Z'));
  await page.route('**/*',r=>new URL(r.request().url()).origin!==origin?r.abort():new URL(r.request().url()).pathname.startsWith('/api/')?r.fulfill({status:503,json:{}}):r.continue());
  await page.addInitScript(({day,fixtureKeys})=>{
   if(sessionStorage.getItem('workspace-control-seed'))return;
   sessionStorage.setItem('workspace-control-seed','yes');
   const make=(id,name,city,currency,extras)=>({id,name,destination:city,currency,budget:200,startDate:day,days:[{id:'d1',day:1,items:[]},{id:'d2',day:2,items:[]}],...extras});
   localStorage.setItem(fixtureKeys[0],JSON.stringify([make('manual-fixture','Melbourne manual','Melbourne','AUD',{source:'manual',days:[{id:'d1',day:1,items:[{id:'known',title:'Gallery ticket',time:'10:00',category:'Tickets',estimate:12.5},{id:'unknown',title:'Late lunch',time:'13:00',category:'Food',estimate:null}]},{id:'d2',day:2,items:[]}]}),make('pip-fixture','Tokyo with Pip','Tokyo','JPY',{})]));
   const pay=(id,amount,currency,itineraryId)=>({id,amount,currency,itineraryId,category:'Food',name:id,day});
   localStorage.setItem(fixtureKeys[1],JSON.stringify({currency:'AUD',expenses:[pay('manual-payment',4321,'AUD','manual-fixture'),pay('pip-payment',985,'JPY','pip-fixture'),pay('unlinked',8831,'AUD',undefined)]}));
   localStorage.setItem(fixtureKeys[2],JSON.stringify({stage:'finished',finishedOn:day,report:{from:day,to:day,days:1,planned:0,unconfirmed:0}}));
  },{day,fixtureKeys});
  const read=()=>page.evaluate(keys=>keys.map(k=>localStorage.getItem(k)),fixtureKeys);
  await page.goto(base+'/trip/pip/manual-fixture?date='+day);
  const baseline=await read();
  const nav=page.getByRole('navigation',{name:'Trip workspace'});
  await nav.waitFor();
  assert.deepEqual(await nav.locator('[data-workspace-view]').evaluateAll(links=>links.map(link=>link.textContent?.trim())),['Itinerary','Routes','What If','Spending','Memories']);
  await page.getByRole('link',{name:'Overview',exact:true}).click();
  await page.waitForURL(/view=overview/);
  await page.getByRole('heading',{name:'Overview',exact:true}).waitFor();
  const overview=page.getByRole('region',{name:'Overview',exact:true});
  await overview.getByText('Melbourne',{exact:true}).waitFor();
  await overview.getByText('1 traveler',{exact:true}).waitFor();
  await overview.getByText('Planning',{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Add stop',exact:true}).count(),0);
  await nav.getByRole('link',{name:'What If'}).click();
  await page.waitForFunction(()=>document.activeElement?.textContent==='What If?');
  await page.getByRole('region',{name:'What If?',exact:true}).getByRole('button',{name:'Walk less',exact:true}).waitFor();
  await nav.getByRole('link',{name:'My Spending'}).click();
  const spending=page.getByRole('region',{name:'My Spending',exact:true});
  await spending.getByRole('list',{name:'Actual spending for this trip'}).getByText(/43\.21/).waitFor();
  assert.doesNotMatch(await spending.innerText(),/985|88\.31/);
  await spending.getByText('AUD 12.50 · partial estimate').waitFor();
  await spending.getByRole('list',{name:'Payment records for this trip'}).getByText('manual-payment',{exact:true}).waitFor();
  assert.equal(await spending.getByText('unlinked',{exact:true}).count(),0);
  assert.equal(await spending.getByRole('link',{name:'Estimate a currency conversion'}).getAttribute('href'),'/currency');
  await spending.getByText('Spending by category').click();
  await spending.locator('dt').getByText('Food',{exact:true}).waitFor();
  await nav.getByRole('link',{name:'My Itinerary'}).click();
  assert.equal(await page.locator('select[aria-label=\"Itinerary day\"]').inputValue(),'d1');
  await page.getByRole('button',{name:'Calendar',exact:true}).waitFor();
  await page.getByRole('button',{name:'Edit itinerary',exact:true}).waitFor();
  await require('./my-plan-navigation.cjs').chooseDay(page,'d2');
  await addStop(page);
  const form=page.getByRole('form',{name:'Add a stop',exact:true});
  await form.getByRole('textbox',{name:'Stop name'}).fill('Unsaved stop on day two');
  await form.getByText('Add time or details (optional)',{exact:true}).click();
  await form.getByLabel('Time (optional)',{exact:true}).fill('15:30');
  await form.getByRole('textbox',{name:'Category (optional)',exact:true}).fill('Museum');
  await form.getByRole('button',{name:'Cancel',exact:true}).click();
  await nav.getByRole('link',{name:'What If',exact:true}).click();
  assert.equal(await form.isVisible(),false,'only the selected workspace panel is shown');
  await nav.getByRole('link',{name:'My Itinerary',exact:true}).click();
  assert.equal(await page.locator('select[aria-label=\"Itinerary day\"]').inputValue(),'d2');
  assert.equal(await form.isVisible(),false);
  assert.equal(await page.getByRole('heading',{name:'Unsaved stop on day two',exact:true}).count(),0);
  await page.getByRole('link',{name:'Overview',exact:true}).click();
  await page.getByRole('region',{name:'Trip status'}).getByRole('button',{name:'Start trip'}).waitFor();
  assert.deepEqual(await read(),baseline);
  assert.ok(await page.evaluate(()=>document.scrollingElement.scrollWidth<=innerWidth+1));
  await nav.getByRole('link',{name:'My Spending'}).click();
  await spending.getByRole('link',{name:'Log an expense for this trip'}).click();
  assert.ok(page.url().includes('expenseTrip=manual-fixture'));
  assert.equal(await page.getByRole('combobox',{name:'Expense itinerary'}).inputValue(),'manual-fixture');
  await page.goto(base+'/trip/pip/pip-fixture');
  await page.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'My Spending'}).click();
  const other=page.getByRole('region',{name:'My Spending',exact:true});
  await other.getByRole('list',{name:'Actual spending for this trip'}).getByText(/985/).waitFor();
  assert.doesNotMatch(await other.innerText(),/43\.21|88\.31/);
  assert.equal(await page.getByRole('button',{name:'Add stop',exact:true}).count(),0);
  await nav.getByRole('link',{name:'My Memories'}).click();
  await page.getByRole('region',{name:'My Memories'}).getByRole('region',{name:'Trip summary'}).waitFor();
  assert.deepEqual(await read(),baseline);
 });
}

test('layout preview can be opened without a trip and contains no payment action',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:820},isMobile:true,hasTouch:true});
 await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 await page.goto(base+'/trip/pip/preview');
 const nav=page.getByRole('navigation',{name:'Trip workspace'});
 await nav.getByRole('link',{name:'My Spending'}).click();
 const panel=page.getByRole('region',{name:'My Spending'});
 await panel.getByText(/Fictional payments demonstrate the budget calculation/).waitFor();
 assert.equal(await panel.getByRole('button',{name:'Add a payment'}).count(),0);
 assert.equal(await panel.getByRole('link',{name:'Log an expense for this trip'}).count(),0);
 await nav.getByRole('link',{name:'What If'}).click();
 await page.getByRole('region',{name:'What If?',exact:true}).getByText(/no live forecast, route, price or opening hours are checked/).waitFor();
 assert.equal(await page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1')),null);
});

test('workspace link labels reflow inside their controls with enlarged text on a narrow phone',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:320,height:820},reducedMotion:'reduce'});
 await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 await page.goto(base+'/trip/pip/preview');
 const nav=page.getByRole('navigation',{name:'Trip workspace'});
 const labels=['My Itinerary','My Routes','What If','My Spending','My Memories'];
 for(const scale of [100,200]){
  await page.evaluate(scale=>{document.documentElement.style.fontSize=scale+'%';},scale);
  for(const label of labels){
   const link=nav.getByRole('link',{name:label,exact:true});
   assert.equal(await link.getAttribute('aria-label'),label);assert.equal(await link.innerText(),label.replace(/^My /,''));
   const fits=await link.evaluate(a=>{
    const frame=a.getBoundingClientRect();const range=document.createRange();range.selectNodeContents(a.querySelector('span'));
    return frame.height>=43.9&&[...range.getClientRects()].every(r=>r.left>=frame.left-.5&&r.right<=frame.right+.5&&r.top>=frame.top-.5&&r.bottom<=frame.bottom+.5);
   });
   assert.ok(fits,label+' label fits at '+scale+'%');
  }
 }
 const spending=nav.getByRole('link',{name:'My Spending',exact:true});
 await spending.focus();
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.activeElement?.textContent==='My Spending');
 await page.goBack();
 await nav.getByRole('link',{name:'My Itinerary',exact:true}).waitFor();
 assert.equal(await nav.getByRole('link',{name:'My Itinerary',exact:true}).getAttribute('aria-current'),'page');
 await page.getByRole('navigation',{name:'Plan navigation'}).getByRole('link',{name:'All trips',exact:true}).click();
 await page.getByRole('heading',{name:'My Trip',exact:true}).waitFor();
});

test('What If makes unverified scenarios unavailable and leaves unsupported days untouched',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:820},isMobile:true,hasTouch:true});
 const requests=[];
 await page.clock.setFixedTime(new Date('2026-12-16T02:00:00Z'));
 await page.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.origin!==origin)return r.abort();
  if(url.pathname.startsWith('/api/')){requests.push(url.pathname);return r.fulfill({status:503,json:{}});}
  return r.continue();
 });
 await page.addInitScript(()=>{
  if(sessionStorage.getItem('what-if-seed'))return;
  sessionStorage.setItem('what-if-seed','yes');
  const p=(id,title,time,category='Activity')=>({id,title,time,category,estimate:null,place:{id:'place-'+id,name:title,latitude:-37.8,longitude:144.95}});
  const name='What If fixture',startDate='2026-12-28';
  const saved={id:'what-if',name,startDate,destination:'Melbourne, Australia',currency:'AUD',budget:120,
   days:[{id:'test-day',day:1,items:[p('gallery','Garden walk','09:00–09:45'),p('ticket','Fixed museum ticket','13:00','Tickets')]}]};
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([saved,{...saved,id:'other',name:'Other trip'}]));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({expenses:[{id:'coffee',name:'Coffee',amount:500,currency:'AUD',day:startDate,category:'Food',itineraryId:'what-if'}]}));
 });
 const snapshot=()=>page.evaluate(()=>({
  trips:JSON.parse(localStorage.getItem('wander.pip.itineraries.v1')),
  ledger:localStorage.getItem('wanderwhiz.trip.v1'),
  life:localStorage.getItem('wander.trip.lifecycle.v1.what-if'),
 }));
 await page.goto(base+'/trip/pip/what-if?view=what-if');
 const panel=page.getByRole('region',{name:'What If'});
 await panel.getByRole('heading',{name:'What If?',exact:true}).waitFor();
 const start=await snapshot();
 assert.equal(await panel.getByText('Not available yet',{exact:true}).count(),0);
 assert.equal(await panel.getByRole('button',{name:'Sleep more',exact:true}).count(),1);
 assert.equal(await panel.getByRole('button',{name:'Compare this day'}).count(),0);
 await panel.getByRole('button',{name:'Walk less',exact:true}).click();
 await panel.getByText(/needs at least four stops/).waitFor();
 assert.deepEqual(await snapshot(),start);
 assert.ok(!requests.some(name=>/route|pip|weather|events|nearby/i.test(name)),requests.join(','));
 assert.ok(await page.evaluate(()=>document.scrollingElement.scrollWidth<=innerWidth+1));
});

for(const width of [320,390,768,1024,1440,1920])test('My Itinerary keeps controls aligned and stays within the screen with enlarged text at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce'});
 await page.route('**/*',r=>new URL(r.request().url()).origin===origin&&!new URL(r.request().url()).pathname.startsWith('/api/')?r.continue():r.abort());
 await seedRouteLayoutFixture(page);await page.goto(base+'/trip/pip/route-layout-fixture');
 const toolbar=page.locator('.ww-studio-bar');
 const calendar=toolbar.getByRole('button',{name:'Calendar',exact:true});
 const add=toolbar.getByRole('button',{name:'Add stop',exact:true});
 await calendar.waitFor();
 const height=async el=>(await el.boundingBox()).height;
 const previous=toolbar.getByRole('button',{name:'Previous day',exact:true}),next=toolbar.getByRole('button',{name:'Next day',exact:true});
 const row=await Promise.all([previous,calendar,next].filter((_,i)=>width<1024||i===1).map(el=>el.boundingBox()));
 assert.ok(row.every(box=>Math.abs(box.y+box.height/2-(row[0].y+row[0].height/2))<=3),'date controls share baseline');
 if(width>=1024){assert.equal(await previous.isVisible(),false);assert.equal(await next.isVisible(),false);const tab=await toolbar.locator('.ww-trip-date-tab').first().boundingBox();assert.ok(Math.abs(tab.y+tab.height/2-(row[0].y+row[0].height/2))<=3);}
 if(width>=1024) {
  const schedule=page.getByRole('region',{name:'Schedule',exact:true});
  const map=page.getByRole('region',{name:"Map of this day's confirmed stops",exact:true});
  assert.equal(await map.isVisible(),false);
  await openPlanPage(page,'Map');await map.waitFor();
  assert.equal(await schedule.isVisible(),false);
  assert.ok((await map.boundingBox()).width>=Math.min(width,1440)*.70);
  await openPlanPage(page,'Day');await require('./my-plan-navigation.cjs').enterEditMode(page);
 }
 assert.ok(await height(calendar)>=44);
 await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
 const noOverflow=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);
 assert.ok(await noOverflow(),'closed controls and map reflow');
 await calendar.click();
 await page.getByRole('region',{name:'Trip calendar',exact:true}).waitFor();
 assert.ok(await noOverflow(),'open calendar does not widen My Itinerary');
 if(width<=390){
  assert.ok(await height(add)<110,'the Add stop button must not stretch to the height of an open calendar');
  assert.ok(await height(calendar)<110,'a readable Calendar label must not be stacked letter by letter');
 }
 await calendar.click();
 await addStop(page);
 await page.getByRole('form',{name:'Add a stop',exact:true}).waitFor();
 assert.ok(await noOverflow(),'stop editor remains inside viewport');
});

for(const width of [320,390,768,1280])for(const hasStay of [false,true])test('saved day toolbar separates primary add, date rail, and Overview-only stay management at '+width+' with stay '+hasStay,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
 page.setDefaultTimeout(9000);
 await page.route('**/*',r=>new URL(r.request().url()).origin!==origin?r.abort():new URL(r.request().url()).pathname.startsWith('/api/')?r.fulfill({json:{places:[],cities:[]}}):r.continue());
 await page.addInitScript(hasStay=>localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'toolbar-fixture',name:'Paris test',destination:'Paris, France',source:'manual',currency:'EUR',budget:0,accommodation:hasStay?'Hotel de Paris':'',transport:hasStay?'Metro':'',startDate:'2027-01-16',days:[{id:'one',items:[{id:'one',title:'[[Paris/7th arrondissement#Q243',time:'10:30',category:'Sightseeing'}]}]}])),hasStay);
 await page.goto(base+'/trip/pip/toolbar-fixture');
 const toolbar=page.locator('.ww-studio-bar');
 const add=toolbar.getByRole('button',{name:'Add stop',exact:true});
 const calendar=toolbar.getByRole('button',{name:'Calendar',exact:true});
 const stay=toolbar.getByRole('button',{name:hasStay?'Stay & transport':'Add stay & transport',exact:true});
 await add.waitFor();await openMenu(page,'Add stop');assert.equal(await stay.count(),0);
 await page.getByRole('heading',{name:'7th arrondissement',exact:true}).waitFor();assert.ok(await page.getByText(/Place name needs review/).isVisible());assert.match(await page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1')),/\[\[Paris\/7th arrondissement#Q243/);
 if(hasStay)await page.locator('.ww-stay-card').getByText('Hotel de Paris',{exact:true}).waitFor();
 const [a,c]=await Promise.all([add,calendar].map(el=>el.boundingBox()));
 assert.ok(a&&c,'both date and trip action groups are present');
 const date=await (width>=1024?toolbar.locator('.ww-trip-date-tab').first():toolbar.getByRole('button',{name:'Previous day'})).boundingBox();
 assert.ok(date);
 assert.ok(Math.abs(date.y+date.height/2-(c.y+c.height/2))<=3,'date and calendar aligned together');
 assert.ok([a,c].every(box=>box.height>=44),'touch targets remain usable');
 const explore=page.getByRole('link',{name:'Add from Explore',exact:true});
 await explore.waitFor();assert.ok((await explore.boundingBox()).height>=44);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await addStop(page);await page.getByRole('form',{name:'Add a stop',exact:true}).waitFor();await page.keyboard.press('Escape');await page.getByRole('link',{name:'Overview',exact:true}).click();await page.getByRole('region',{name:'Manage stay and transport'}).getByRole('button',{name:hasStay?'Stay & transport':'Add stay & transport',exact:true}).waitFor();
});

for(const width of [320,390,768,1024,1440,1920])test('computed My Trip type roles scale at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
 await page.route('**/*',r=>new URL(r.request().url()).origin!==origin?r.abort():new URL(r.request().url()).pathname.startsWith('/api/')?r.fulfill({status:503,json:{}}):r.continue());
 await page.addInitScript(()=>{
  const key='wander.pip.itineraries.v1';
  if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify([{id:'type-fixture',name:'Melbourne manual',destination:'Melbourne, Australia',currency:'AUD',budget:50,startDate:'2026-12-16',days:[{id:'d1',items:[{id:'ticket',title:'Gallery ticket',time:'10:00',category:'Tickets',estimate:12.5}]}]}]));
 });
 // Navigating among lazy workspaces may replace headings after the first one
 // becomes visible. Read all three connected, rendered headings in one frame,
 // without waiting for the expected font-size or weight thresholds.
 const values=async(section,card,plan)=>{
  const snapshot=await page.waitForFunction(({section,card,plan})=>{
   const patterns=['^Melbourne manual$',section,card];
   const headings=patterns.map((pattern,index)=>Array.from(document.querySelectorAll('h'+(index===1&&plan?3:index+1))).filter(el=>el.isConnected&&el.getClientRects().length>0&&new RegExp(pattern).test(el.textContent.trim())));
   if(headings.some(matches=>matches.length!==1))return null;
   const result=headings.map(([el])=>{const s=getComputedStyle(el);return {size:parseFloat(s.fontSize),weight:Number(s.fontWeight),line:parseFloat(s.lineHeight)}});
   return result.every(v=>Number.isFinite(v.size)&&v.size>0&&Number.isFinite(v.weight)&&v.weight>0&&Number.isFinite(v.line)&&v.line>0)?result:null;
  },{section:section.source,card:card.source,plan});
  try{return await snapshot.jsonValue();}finally{await snapshot.dispose();}
 };
 for(const [view,section,card] of [
  ['plan',/^Itinerary$/,/^Gallery ticket$/],
  ['spending',/^My Spending$/,/^Planned budget$/],
  ['memories',/^My Memories$/,/^Recorded visits$/],
 ]){
  await page.goto(base+'/trip/pip/type-fixture?view='+view);
  const h1=page.getByRole('heading',{name:'Melbourne manual',exact:true});
  const h2=page.getByRole('heading',{level:view==='plan'?3:2,name:section});
  const h3=page.getByRole('heading',{level:3,name:card});
  await Promise.all([h1,h2,h3].map(heading=>heading.waitFor()));
  const normal=await values(section,card,view==='plan');
  assert.ok(normal[0].size>=26&&normal[0].size<=28,JSON.stringify({view,normal}));
  assert.ok(normal[1].size>=(view==='plan'?16:18)&&normal[1].size<=20,JSON.stringify({view,normal}));
  assert.equal(normal[2].size,16,JSON.stringify({view,normal}));
  assert.equal(normal[2].weight,650);
  assert.ok(normal.every(value=>value.line>=value.size));
  await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
  const zoom=await values(section,card,view==='plan');
  assert.ok(zoom.every((v,i)=>v.size>=1.85*normal[i].size),JSON.stringify({view,normal,zoom}));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),view+' fits the viewport at 200%');
  if(view==='spending'){
   if(width===320){
    const fallback=await page.addStyleTag({content:'.ww-page{font-family:DejaVu Sans,sans-serif!important}'});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'budget fits with wider fallback font');
    await page.getByText('Budget guidance and targets',{exact:true}).click();
    const categories=page.getByRole('list',{name:'Category spending targets'});
    assert.ok(await categories.locator('li').evaluateAll(rows=>rows.every(el=>el.scrollWidth<=el.clientWidth+1)),'budget category names and amounts fit with wider fallback font');
    await fallback.evaluate(el=>el.remove());
   }
   const cards=page.locator('.ww-workspace-spending > div');
   assert.equal(await cards.count(),3);
   assert.ok(await cards.evaluateAll(items=>items.every(card=>{
    const content=card.querySelectorAll('h3,p,small');
    return card.scrollWidth<=card.clientWidth+1&&[...content].every(el=>el.scrollWidth<=el.clientWidth+1||el.clientWidth===0);
   })),'budget, estimate, and payment summaries fit in their cards at 200%');
  }
 }
});

test('global My Trip labels reflow without clipping at 200% text size on a 320px phone',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:320,height:850}});
 await page.route('**/*',r=>new URL(r.request().url()).origin!==origin?r.abort():new URL(r.request().url()).pathname.startsWith('/api/')?r.fulfill({status:503,json:{}}):r.continue());
 for(const fragment of ['','#trip-favorites','#trip-spending','#trip-sync']){
  await page.goto(base+'/trip'+fragment);
  const nav=page.getByRole('navigation',{name:'My Trip sections'});
  await nav.getByRole('link',{name:'My Account / Sync',exact:true}).waitFor();
  await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
  assert.equal(await nav.locator('a').evaluateAll(links=>links.every(link=>{
   const text=link.querySelector('strong')?.getBoundingClientRect(),control=link.getBoundingClientRect();
   return text&&text.left>=control.left&&text.right<=control.right+1;
  })),true,fragment);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),fragment);
 }
});

test('verified destination notes appear only in Overview and never borrow another city’s notes',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce'});
  await page.route('**/*',r=>new URL(r.request().url()).origin!==origin?r.abort():new URL(r.request().url()).pathname.startsWith('/api/')?r.fulfill({status:503,json:{}}):r.continue());
  await page.addInitScript(()=>{
   const make=(id,destination)=>({id,name:destination,destination,currency:'AUD',budget:200,startDate:'2026-12-28',source:'manual',days:[{id:'d1',day:1,items:[]}]});
   localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([make('tokyo-brief','Tokyo, Japan'),make('osaka-brief','Osaka, Japan'),make('melbourne-brief','Melbourne, Australia')]));
  });
  await page.goto(base+'/trip/pip/tokyo-brief?view=overview');
  const brief=page.getByRole('region',{name:'A little Tokyo'});
  await brief.getByText(/Sensō-ji in Asakusa/).waitFor();
  assert.equal(await brief.getByText('Local food',{exact:true}).isVisible(),false);
  await brief.getByText('Local tips',{exact:true}).click();
  await brief.getByText('Local food',{exact:true}).waitFor();
  assert.equal(await brief.getByRole('link',{name:'Visitor guide'}).count(),3);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'My Itinerary',exact:true}).click();
  await page.getByRole('region',{name:'Itinerary',exact:true}).waitFor();
  assert.equal(await brief.count(),0);
  await page.goto(base+'/trip/pip/osaka-brief?view=overview');
  const others=page.getByRole('region',{name:'Overview',exact:true});
  await others.getByRole('link',{name:'Explore Osaka',exact:true}).waitFor();
  assert.equal(await brief.count(),0);
  await page.goto(base+'/trip/pip/melbourne-brief?view=overview');
  await page.getByRole('region',{name:'A little Melbourne'}).getByText(/Explore Melbourne through its coffee lanes/).waitFor();
  await page.close();
 }
});

for(const width of [320,390,834,1280])test('Overview actions look and behave like distinct links at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());const page=await browser.newPage({viewport:{width,height:820},reducedMotion:'reduce',isMobile:width<500,hasTouch:width<500});
 await page.route('**/*',r=>new URL(r.request().url()).origin!==origin?r.abort():new URL(r.request().url()).pathname.startsWith('/api/')?r.fulfill({status:503,json:{}}):r.continue());
 await page.addInitScript(()=>{localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'overview-perth',name:'Perth',destination:'Perth, Australia',currency:'AUD',budget:200,startDate:'2026-12-15',source:'manual',days:[{id:'d1',day:1,items:[]}]}]));});
 await page.goto(base+'/trip/pip/overview-perth?view=overview');const region=page.getByRole('region',{name:'Overview',exact:true});await region.waitFor();
 const group=region.locator('.ww-overview-actions');const plan=group.getByRole('link',{name:'Open My Itinerary',exact:true}),explore=group.getByRole('link',{name:'Explore Perth',exact:true});
 await explore.waitFor();assert.equal(await group.getByRole('link',{name:'Plan with Pip',exact:true}).count(),0);assert.match(await plan.getAttribute('href'),/view=plan/);assert.equal(await group.getByRole('link',{name:'Open My Memories',exact:true}).count(),0);assert.match(await explore.getAttribute('href'),/attractions/);
 const bounds=await group.locator('a').evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return {x:r.x,y:r.y,w:r.width,h:r.height,bg:s.backgroundColor,border:s.borderTopWidth};}));assert.equal(bounds.length,2);assert.equal(await page.getByRole("button",{name:"Trip settings",exact:true}).count(),1);assert.ok(bounds.every(b=>b.h>=44&&b.border==='1px'));assert.notEqual(bounds[0].bg,bounds[1].bg);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(width<560)assert.ok(bounds.slice(1).every((b,i)=>bounds[i].y+bounds[i].h<=b.y));else for(let i=0;i<bounds.length;i++)for(let j=i+1;j<bounds.length;j++){const a=bounds[i],b=bounds[j];assert.ok(a.x+a.w<=b.x+1||b.x+b.w<=a.x+1||a.y+a.h<=b.y+1||b.y+b.h<=a.y+1,'actions may wrap in the right-hand overview column but cannot cover one another');}
 await plan.click();await page.waitForURL(/view=plan/);
});
