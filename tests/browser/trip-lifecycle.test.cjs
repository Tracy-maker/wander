const {revealReceiptDetails}=require('./receipt-details.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');

for(const mobile of [false,true])test('My Trip records visits, archives, downloads, and reopens on '+(mobile?'mobile':'desktop'),async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile});
 const page=await context.newPage();
 page.setDefaultTimeout(8000);
 await page.clock.setFixedTime(new Date('2025-11-16T03:00:00Z')); // Midday on the last local travel day in Osaka.
 await page.route(/^https:\/\/(tile\.openstreetmap\.org|fonts\.googleapis\.com|fonts\.gstatic\.com)\//,r=>r.abort());
 await page.addInitScript(()=>{
  if(localStorage.getItem('wander.pip.itineraries.v1'))return;
  const stop=(id,title,place)=>({id,title,time:'',category:'Sightseeing',estimate:null,...(place?{place}:{})});
  const place={id:'museum',name:'Osaka Science Museum',latitude:34.6925,longitude:135.492};
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([
   {id:'life-osaka',destination:'Osaka',name:'Osaka break',source:'manual',currency:'JPY',budget:300,startDate:'2025-11-15',days:[
    {id:'day-one',day:1,items:[stop('science-one','Osaka Science Museum',place),stop('night-market','Night market')]},
    {id:'day-two',day:2,items:[stop('science-two','Osaka Science Museum again',place)]},
   ]},
   {id:'life-melbourne',destination:'Melbourne',name:'Melbourne break',source:'manual',currency:'AUD',budget:0,startDate:'2025-12-20',days:[{id:'day-three',day:1,items:[]}]},
  ]));
   localStorage.setItem('wander.trip.lifecycle.v1.life-osaka',JSON.stringify({stage:'planning',notes:[
   {date:'2025-11-15',title:'Museum day',text:'Really enjoyed the planetarium. <img src=https://example.invalid/private-note-test>'},
   {date:'2025-11-16',title:'A walk by the river',text:'We stayed until sunset.'}
  ],visits:[],reviewedDates:[]}));
  const receipt=(id,category,currency,amount,itineraryId,day='2025-11-15')=>({id,name:id,day,category,currency,amount,itineraryId});
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',expenses:[
   receipt('linked-1','Tickets','JPY',200,'life-osaka'),receipt('linked-2','Food','AUD',1234,'life-osaka'),
   receipt('linked-3','Food','JPY',50,'life-osaka','2025-11-16'),
   receipt('elsewhere','Tickets','JPY',700,'life-melbourne'),receipt('unlinked','Food','JPY',900),
  ]}));
 });
 await page.goto(base+'/trip');
 const original=await page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1'));
 await page.getByRole('link',{name:/Osaka.*Osaka break/}).click();
 const lifecycle=page.getByRole('region',{name:'Trip status',exact:true});
 await page.getByRole('link',{name:'Overview',exact:true}).click();
 await lifecycle.getByText('Planning',{exact:true}).waitFor();
 assert.equal(await page.getByText('Review this day',{exact:true}).count(),0);
 await lifecycle.getByRole('button',{name:'Start trip'}).click();
 await page.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'My Itinerary',exact:true}).click();
 await page.getByText('Review this day',{exact:true}).click();
 const museum=page.getByRole('checkbox',{name:'Osaka Science Museum',exact:true});
 assert.equal(await museum.isChecked(),false);
 await museum.check();
 const readNotes=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wander.trip.lifecycle.v1.life-osaka')).notes);
 const originalNotes=await readNotes();
 assert.equal(originalNotes.length,2);
 assert.equal(await page.getByRole('region',{name:'Travel note for the selected day',exact:true}).count(),0);
 assert.equal(await page.getByRole('button',{name:'Add note',exact:true}).count(),0);
 await page.getByRole('button',{name:'Mark day reviewed'}).click();
 assert.match(await page.getByText('Reviewed · 1 visit recorded').innerText(),/Reviewed/);
 assert.equal(await page.getByRole('checkbox',{name:'Night market'}).isChecked(),false);
 await page.getByRole('button',{name:'Next day'}).click();
 await page.getByText('Previously visited · revisit allowed',{exact:true}).waitFor();
 await page.getByText('Review this day',{exact:true}).click();
 assert.equal(await page.getByRole('checkbox',{name:'Osaka Science Museum again',exact:true}).isChecked(),false);
 await page.getByRole('checkbox',{name:'Osaka Science Museum again',exact:true}).check();
 assert.deepEqual(await readNotes(),originalNotes);
 await page.reload();
 await page.getByText('Review this day',{exact:true}).click();
 assert.equal(await page.getByRole('checkbox',{name:'Osaka Science Museum again',exact:true}).isChecked(),true);
 await page.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'My Memories',exact:true}).click();
 const journal=page.getByRole('region',{name:'Recorded visits',exact:true});
 assert.match(await journal.innerText(),/Osaka Science Museum/);
 assert.doesNotMatch(await journal.innerText(),/Night market/);
 const notes=page.getByRole('region',{name:'Trip notes',exact:true});
 assert.match(await notes.innerText(),/Museum day/);
 assert.equal(await page.locator('.ww-fieldnotes-memory-cover').count(),0);
 await page.getByRole('link',{name:'Overview',exact:true}).click();await lifecycle.getByRole('button',{name:'End trip'}).click();
 await lifecycle.getByRole('button',{name:'Cancel'}).click();
 await lifecycle.getByText('Traveling',{exact:true}).waitFor();
 await lifecycle.getByRole('button',{name:'End trip'}).click();
 await lifecycle.getByRole('button',{name:'Finish & archive'}).click();
 await page.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'My Memories',exact:true}).click();const report=page.getByRole('region',{name:'Trip summary'});
 await report.getByText('2 visits recorded · 1 planned stop not marked visited',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Add stop',exact:true}).count(),0);
 await report.getByText('See recorded visits',{exact:true}).click();
 assert.match(await report.innerText(),/Osaka Science Museum/);
 assert.doesNotMatch(await report.innerText(),/Museum day|Really enjoyed the planetarium|Daily notes/);
 assert.equal(await report.getByRole('form',{name:'Daily note'}).count(),0);
 const spending=report.getByRole('region',{name:'Trip report spending'});
 await spending.getByText('Linked payments by category',{exact:true}).click();
 const amounts=await spending.innerText();
 assert.match(amounts,/Budget:\s*[^\n]*300 JPY/);
 assert.match(amounts,/Difference before other currencies:\s*[^\n]*50 JPY/);
 assert.match(amounts,/not a total trip balance/);
 assert.match(amounts,/Tickets.*200 JPY/s);
 assert.match(amounts,/Food.*12\.34 AUD/s);
 assert.doesNotMatch(amounts,/700 JPY|900 JPY/);
 await spending.getByText('Linked payments by date',{exact:true}).click();
 const yenDays=spending.getByRole('region',{name:'Daily payments in JPY'});
 assert.match(await yenDays.innerText(),/2025-11-15.*200 JPY/s);
 const audDays=spending.getByRole('region',{name:'Daily payments in AUD'});
 assert.match(await audDays.innerText(),/2025-11-15.*12\.34 AUD/s);
 assert.deepEqual(await yenDays.locator('.ww-report-chart-track>span').evaluateAll(elements=>elements.map(el=>el.style.width)),['100%','25%']);
 assert.deepEqual(await audDays.locator('.ww-report-chart-track>span').evaluateAll(elements=>elements.map(el=>el.style.width)),['100%']);
 await report.getByText('Visited places map',{exact:true}).click();
 const plot=report.getByRole('img',{name:'Schematic map of confirmed visits'});
 await plot.waitFor();
 assert.equal(await plot.locator('[data-visit-pin]').count(),1);
 assert.match(await plot.locator('title').textContent(),/Osaka Science Museum again/);
 const places=report.getByRole('list',{name:'Places shown on the map'});
 assert.equal(await places.getByRole('listitem').count(),2);
 assert.doesNotMatch(await places.innerText(),/Night market/);
 if(mobile)assert.ok(await report.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 const includeNotes=report.getByRole('checkbox',{name:'Include daily notes in the download'});
 assert.equal(await includeNotes.count(),0);
 await report.getByRole('link',{name:'Export from Overview'}).click();
 const privateDownload=page.waitForEvent('download');
 await lifecycle.getByRole('button',{name:'Download trip summary'}).click();
 const noNotes=await readFile(await (await privateDownload).path(),'utf8');
 assert.doesNotMatch(noNotes,/Museum day|Really enjoyed the planetarium/);
 assert.doesNotMatch(noNotes,/Daily notes/);
 assert.match(noNotes,/Planned budget: .*300 JPY/);
 assert.match(noNotes,/Food: .*12\.34 AUD/);
 assert.match(noNotes,/2025-11-15: .*12\.34 AUD/);
 assert.doesNotMatch(noNotes,/700 JPY|900 JPY/);
 const visualEvent=page.waitForEvent('download');
 await lifecycle.getByRole('button',{name:'Download visual summary'}).click();
 const visual=await visualEvent;
 assert.equal(visual.suggestedFilename(),'Osaka-break-summary.html');
 const html=await readFile(await visual.path(),'utf8');
 assert.doesNotMatch(html,/Museum day|Really enjoyed the planetarium|<script|Night market/);
 assert.match(html,/Content-Security-Policy/);
 const detached=await page.context().newPage();
 let remote=0;
 detached.on('request',()=>remote++);
 await detached.setContent(html);
 await detached.getByRole('img',{name:'Schematic map of confirmed visits'}).waitFor();
 await detached.getByRole('region',{name:'Daily payments in JPY'}).getByText(/50 JPY/).waitFor();
 assert.equal(remote,0);
 await detached.close();
 const pendingDownload=page.waitForEvent('download');
 await lifecycle.getByRole('button',{name:'Download trip summary'}).click();
 const download=await pendingDownload;
 assert.equal(download.suggestedFilename(),'Osaka-break-summary.txt');
 const contents=await readFile(await download.path(),'utf8');
 assert.match(contents,/Visits recorded: 2/);
 assert.match(contents,/Dates reviewed: 1/);
 assert.doesNotMatch(contents,/Museum day|Really enjoyed the planetarium|Daily notes/);
 assert.doesNotMatch(contents,/Night market/);
 assert.equal(await page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1')),original);
 await page.getByRole('link',{name:'All trips'}).click();
 const saved=page.getByRole('region',{name:'Saved itineraries',exact:true});
 await saved.getByRole('heading',{name:'Melbourne break'}).waitFor();
 assert.equal(await saved.getByRole('heading',{name:'Osaka break'}).count(),0);
 await page.getByText('Archived trips (1)',{exact:true}).click();
 const archive=page.getByRole('region',{name:'Archived itineraries',exact:true});
 await archive.getByRole('link',{name:/Osaka.*Osaka break/}).click();
 await page.getByRole('link',{name:'Overview',exact:true}).click();
 await lifecycle.getByRole('button',{name:'Reopen trip'}).click();
 await lifecycle.getByRole('button',{name:'Confirm reopen'}).click();
 await lifecycle.getByText('Traveling',{exact:true}).waitFor();
 await page.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'My Itinerary',exact:true}).click();
 await page.getByRole('button',{name:'Edit itinerary',exact:true}).waitFor();
 await page.getByRole('button',{name:'Previous day'}).click();
 await page.getByText('Review this day',{exact:true}).click();
 assert.equal(await page.getByRole('checkbox',{name:'Osaka Science Museum',exact:true}).isChecked(),true);
 assert.deepEqual(await readNotes(),originalNotes);
 assert.equal(await page.getByRole('button',{name:'Edit note',exact:true}).count(),0);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
});

test('destination evening invites optional review and never confirms a future stop',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({timezoneId:'America/Los_Angeles'});
 page.setDefaultTimeout(8000);
 // 19:00 in Osaka even though it is still early morning on the device.
 await page.clock.setFixedTime(new Date('2025-11-15T10:00:00.000Z'));
 await page.addInitScript(()=>{
  const items=[{id:'s1',title:'Osaka Castle',time:'',category:'Sightseeing',estimate:null}];
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([
   {id:'eve-osaka',destination:'Osaka',name:'Osaka break',source:'manual',currency:'JPY',budget:0,startDate:'2025-11-15',days:[
    {id:'day-one',day:1,items},{id:'day-two',day:2,items:[{...items[0],id:'s2'}]},
   ]},
  ]));
 });
 await page.goto(base+'/trip/pip/eve-osaka');
 await page.getByRole('link',{name:'Overview',exact:true}).click();
 await page.getByRole('button',{name:'Start trip'}).click();
 await page.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'My Itinerary',exact:true}).click();
 await page.getByText('Where did you go today?',{exact:true}).click();
 assert.equal(await page.getByRole('checkbox',{name:'Osaka Castle',exact:true}).isChecked(),false);
 await page.getByRole('button',{name:'Mark day reviewed'}).click();
 assert.equal(await page.getByRole('checkbox',{name:'Osaka Castle',exact:true}).isChecked(),false);
 await page.getByRole('button',{name:'Next day'}).click();
 await page.getByText('Review this day',{exact:true}).click();
 await page.getByText('When it’s 2025-11-16 or later, you can record the stops you actually visited.',{exact:true}).waitFor();
 assert.equal(await page.getByRole('checkbox').count(),0);
});


for(const width of [390,1280])test('Spending keeps historical notes hidden and simply shows expenses at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500});
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await page.addInitScript(()=>{
  if(sessionStorage.getItem('archival-note-fixture'))return;
  sessionStorage.setItem('archival-note-fixture','yes');
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'historic',name:'Osaka break',destination:'Osaka',startDate:'2026-11-15',currency:'JPY',budget:0,days:[{items:[]}]}]));
  localStorage.setItem('wander.trip.lifecycle.v1.historic',JSON.stringify({stage:'planning',notes:[{date:'2026-11-15',text:'Private linked note'}]}));
  localStorage.setItem('wander.trip.lifecycle.v1.__spending_date_notes__',JSON.stringify({stage:'planning',notes:[{date:'2026-11-16',text:'Private unlinked note'}]}));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'JPY',currencyManual:true,expenses:[{id:'meal',name:'Dinner',day:'2026-11-16',currency:'JPY',category:'Food',amount:600}]}));
 });
 const readNotes=()=>page.evaluate(()=>['historic','__spending_date_notes__'].map(id=>localStorage.getItem('wander.trip.lifecycle.v1.'+id)));
 await page.goto(base+'/trip?spendingDate=2026-11-15#trip-spending');
 const initial=await readNotes();
 assert.equal(initial.length,2);
 const calendar=page.getByRole('region',{name:'Monthly spending calendar'});
 const first=calendar.getByRole('button',{name:'Spending on 2026-11-15',exact:true});
 const second=calendar.getByRole('button',{name:'Spending on 2026-11-16',exact:true});
 assert.equal(await first.getAttribute('aria-description'),null);
 await second.click();
 await calendar.getByText('Dinner',{exact:true}).waitFor();
 assert.equal(await second.getAttribute('aria-description'),null);
 assert.equal(await page.getByRole('button',{name:'Day notes',exact:true}).count(),0);
 assert.equal(await calendar.getByRole('region',{name:'Travel note for the selected day',exact:true}).count(),0);
 assert.doesNotMatch(await calendar.innerText(),/Private linked note|Private unlinked note/);
 assert.deepEqual(await readNotes(),initial);
});

test('future days support planned entries, explicit payment and legacy actual date corrections',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844},timezoneId:'Australia/Melbourne'});
 await page.clock.setFixedTime(new Date('2026-12-13T02:00:00Z'));
 await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
 await page.addInitScript(()=>{
  if(sessionStorage.getItem('future-actual-fixture'))return;
  sessionStorage.setItem('future-actual-fixture','yes');
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',currencyManual:true,expenses:[{id:'old-actual',name:'Old wrong date',day:'2026-12-14',category:'Food',amount:625,currency:'AUD'}]}));
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'tomorrow',name:'Tomorrow plan',destination:'Melbourne',startDate:'2026-12-14',days:[{id:'one',items:[]}],budget:20,currency:'AUD',source:'manual'}]));
 });
 await page.goto(base+'/trip?spendingDate=2026-12-14#trip-spending');
 const tracker=page.getByRole('region',{name:'Daily log',exact:true});
 await tracker.getByText(/Future expenses are saved as planned/).waitFor();
 assert.equal(await tracker.getByRole('form',{name:'Log an expense',exact:true}).count(),1);
 assert.equal(await page.getByRole('button',{name:'Add note',exact:true}).count(),0);
 // Invalid submissions still cannot create a record.
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')).expenses);
 const original=await read();
 await tracker.locator('form[aria-label="Log an expense"]').evaluate(form=>form.requestSubmit());
 assert.deepEqual(await read(),original);
 const calendar=page.getByRole('region',{name:'Monthly spending calendar'});
 await calendar.getByRole('button',{name:'Edit expense Old wrong date',exact:true}).click();
 const editor=calendar.getByRole('form',{name:'Edit expense',exact:true});
 await editor.getByText('Actual spending can only be logged for today or an earlier date.',{exact:true}).waitFor();
 assert.equal(await editor.getByRole('button',{name:'Save changes',exact:true}).isDisabled(),true);
 await editor.evaluate(form=>form.requestSubmit());
 assert.deepEqual(await read(),original);
 await editor.getByLabel('Expense date',{exact:true}).fill('2026-12-13');
 await editor.getByRole('button',{name:'Save changes',exact:true}).click();
 assert.equal((await read())[0].day,'2026-12-13');
 const form=tracker.getByRole('form',{name:'Log an expense',exact:true});
 await revealReceiptDetails(form);await form.getByLabel('Purchase name',{exact:true}).fill('Coffee today');
 await form.getByLabel('Expense amount',{exact:true}).fill('4');
 await form.getByRole('button',{name:'Add expense',exact:true}).click();
 assert.deepEqual((await read()).map(e=>e.day),['2026-12-13','2026-12-13']);
 await calendar.getByRole('button',{name:'Spending on 2026-12-14',exact:true}).click();
 await form.getByLabel('Expense amount',{exact:true}).fill('22');
 await revealReceiptDetails(form);
 await form.getByLabel('Purchase name',{exact:true}).fill('Future hotel');
 await form.getByRole('button',{name:'Add planned expense',exact:true}).click();
 await calendar.getByText('Planned · not paid',{exact:true}).waitFor();
 let scheduled=(await read()).find(e=>e.name==='Future hotel');
 assert.equal(scheduled.amount,0);assert.equal(scheduled.plannedAmount,2200);assert.equal(scheduled.status,'planned');
 await calendar.getByRole('button',{name:'Edit expense Future hotel',exact:true}).click();
 const scheduledEditor=calendar.getByRole('form',{name:'Edit expense',exact:true});
 await scheduledEditor.getByLabel('Amount',{exact:true}).fill('25');
 await scheduledEditor.getByRole('button',{name:'Save changes',exact:true}).click();
 assert.equal((await read()).find(e=>e.id===scheduled.id).plannedAmount,2500);
 await calendar.getByRole('button',{name:/Future hotel.*Planned/}).click();
 assert.equal(await calendar.getByRole('button',{name:'Mark paid',exact:true}).isDisabled(),true);
 await page.clock.setFixedTime(new Date('2026-12-15T02:00:00Z'));
 await page.reload();
 await calendar.getByText('Planned · not paid',{exact:true}).waitFor();
 await calendar.getByRole('button',{name:/Future hotel.*Planned/}).click();
 page.once('dialog',dialog=>dialog.accept());
 await calendar.getByRole('button',{name:'Mark paid',exact:true}).click();
 await calendar.getByText('Expense marked paid.',{exact:true}).waitFor();
 scheduled=(await read()).find(e=>e.id===scheduled.id);
 assert.equal(scheduled.amount,2500);assert.equal(scheduled.status,undefined);
 await page.getByRole('link',{name:'Tomorrow plan · Melbourne',exact:true}).click();
 await page.getByRole('heading',{name:'Day 1 · 2026-12-14'}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Edit itinerary',exact:true}).isEnabled(),true);
});
