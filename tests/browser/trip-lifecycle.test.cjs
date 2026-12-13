const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');

for(const mobile of [false,true])test('My Trip records visits, archives, downloads, and reopens on '+(mobile?'mobile':'desktop'),async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile});
 page.setDefaultTimeout(8000);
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
 await lifecycle.getByText('Planning',{exact:true}).waitFor();
 assert.equal(await page.getByText('Review this day',{exact:true}).count(),0);
 await lifecycle.getByRole('button',{name:'Start trip'}).click();
 await page.getByText('Review this day',{exact:true}).click();
 const museum=page.getByRole('checkbox',{name:'Osaka Science Museum',exact:true});
 assert.equal(await museum.isChecked(),false);
 await museum.check();
 const journal=page.getByRole('region',{name:'Travel note for the selected day',exact:true});
 assert.equal(await journal.getByRole('form').count(),0);
 await journal.getByRole('button',{name:'Add note',exact:true}).click();
 const dayTitle=page.getByRole('textbox',{name:'Note title (optional)'});
 assert.equal(await dayTitle.getAttribute('maxlength'),'40');
 await page.getByText('0 / 40 characters',{exact:true}).waitFor();
 await dayTitle.fill('Museum day');
 await page.getByText('10 / 40 characters',{exact:true}).waitFor();
 const dayNote=page.getByRole('textbox',{name:'Day note (optional)'});
 assert.equal(await dayNote.getAttribute('maxlength'),'300');
 await page.getByText('0 / 300 characters',{exact:true}).waitFor();
 const noteText='Really enjoyed the planetarium. <img src=https://example.invalid/private-note-test>';
 await dayNote.fill(noteText);
 await page.getByText(noteText.length+' / 300 characters',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Save day note'}).click();
 const post=journal.getByRole('article');
 await post.getByRole('heading',{name:'Museum day',exact:true}).waitFor();
 assert.equal(await post.locator('time').getAttribute('datetime'),'2025-11-15');
 assert.equal(await journal.getByRole('form').count(),0);
 await page.getByRole('button',{name:'Mark day reviewed'}).click();
 assert.match(await page.getByText('Reviewed · 1 visit recorded').innerText(),/Reviewed/);
 assert.equal(await page.getByRole('checkbox',{name:'Night market'}).isChecked(),false);
 await page.getByRole('button',{name:'Next day'}).click();
 await page.getByText('Previously visited · revisit allowed',{exact:true}).waitFor();
 await page.getByText('Review this day',{exact:true}).click();
 assert.equal(await page.getByRole('checkbox',{name:'Osaka Science Museum again',exact:true}).isChecked(),false);
 await page.getByRole('checkbox',{name:'Osaka Science Museum again',exact:true}).check();
 await journal.getByRole('button',{name:'Add note',exact:true}).click();
 await dayTitle.fill('A walk by the river');
 await journal.getByRole('textbox',{name:'Day note (optional)'}).fill('We stayed until sunset.');
 await journal.getByRole('button',{name:'Save day note'}).click();
 await journal.getByRole('article').getByText('We stayed until sunset.',{exact:true}).waitFor();
 await page.reload();
 await page.getByText('Review this day',{exact:true}).click();
 assert.equal(await page.getByRole('checkbox',{name:'Osaka Science Museum again',exact:true}).isChecked(),true);
 await lifecycle.getByRole('button',{name:'End trip'}).click();
 await lifecycle.getByRole('button',{name:'Cancel'}).click();
 await lifecycle.getByText('Traveling',{exact:true}).waitFor();
 await lifecycle.getByRole('button',{name:'End trip'}).click();
 await lifecycle.getByRole('button',{name:'Finish & archive'}).click();
 const report=page.getByRole('region',{name:'Trip summary'});
 await report.getByText('2 visits recorded · 1 planned stop not marked visited',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Add stop',exact:true}).count(),0);
 await report.getByText('See visits and notes',{exact:true}).click();
 await report.getByText('Really enjoyed the planetarium.',{exact:false}).waitFor();
 await report.getByText('Museum day',{exact:true}).waitFor();
 assert.deepEqual(await report.getByRole('article').getByRole('heading').allTextContents(),['A walk by the river','Museum day']);
 assert.equal(await report.getByRole('button',{name:'Edit note',exact:true}).count(),0);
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
 assert.equal(await includeNotes.isChecked(),false);
 const privateDownload=page.waitForEvent('download');
 await report.getByRole('button',{name:'Download trip summary'}).click();
 const noNotes=await readFile(await (await privateDownload).path(),'utf8');
 assert.doesNotMatch(noNotes,/Museum day|Really enjoyed the planetarium/);
 assert.match(noNotes,/Not included in this download\./);
 assert.match(noNotes,/Planned budget: .*300 JPY/);
 assert.match(noNotes,/Food: .*12\.34 AUD/);
 assert.match(noNotes,/2025-11-15: .*12\.34 AUD/);
 assert.doesNotMatch(noNotes,/700 JPY|900 JPY/);
 const visualEvent=page.waitForEvent('download');
 await report.getByRole('button',{name:'Download visual summary'}).click();
 const visual=await visualEvent;
 assert.equal(visual.suggestedFilename(),'Osaka-break-summary.html');
 const html=await readFile(await visual.path(),'utf8');
 assert.doesNotMatch(html,/Museum day|Really enjoyed the planetarium|<script|Night market/);
 assert.match(html,/Content-Security-Policy/);
 const detached=await browser.newPage();
 let remote=0;
 detached.on('request',()=>remote++);
 await detached.setContent(html);
 await detached.getByRole('img',{name:'Schematic map of confirmed visits'}).waitFor();
 await detached.getByRole('region',{name:'Daily payments in JPY'}).getByText(/50 JPY/).waitFor();
 assert.equal(remote,0);
 await detached.close();
 await includeNotes.check();
 const notesVisualEvent=page.waitForEvent('download');
 await report.getByRole('button',{name:'Download visual summary'}).click();
 const visualWithNotes=await readFile(await (await notesVisualEvent).path(),'utf8');
 assert.match(visualWithNotes,/Museum day.*Really enjoyed the planetarium/);
 assert.match(visualWithNotes,/&lt;img src=https:\/\/example\.invalid\/private-note-test&gt;/);
 assert.doesNotMatch(visualWithNotes,/<img|<script/);
 const pendingDownload=page.waitForEvent('download');
 await report.getByRole('button',{name:'Download trip summary'}).click();
 const download=await pendingDownload;
 assert.equal(download.suggestedFilename(),'Osaka-break-summary.txt');
 const contents=await readFile(await download.path(),'utf8');
 assert.match(contents,/Visits recorded: 2/);
 assert.match(contents,/Dates reviewed: 1/);
 assert.match(contents,/Museum day.*Really enjoyed the planetarium/);
 assert.doesNotMatch(contents,/Night market/);
 assert.equal(await page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1')),original);
 await page.getByRole('link',{name:'All trips'}).click();
 const saved=page.getByRole('region',{name:'Saved itineraries',exact:true});
 await saved.getByRole('heading',{name:'Melbourne break'}).waitFor();
 assert.equal(await saved.getByRole('heading',{name:'Osaka break'}).count(),0);
 await page.getByText('Archived trips (1)',{exact:true}).click();
 const archive=page.getByRole('region',{name:'Archived itineraries',exact:true});
 await archive.getByRole('link',{name:/Osaka.*Osaka break/}).click();
 await lifecycle.getByRole('button',{name:'Reopen trip'}).click();
 await lifecycle.getByRole('button',{name:'Confirm reopen'}).click();
 await lifecycle.getByText('Traveling',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Add stop',exact:true}).waitFor();
 await page.getByRole('button',{name:'Previous day'}).click();
 await page.getByText('Review this day',{exact:true}).click();
 assert.equal(await page.getByRole('checkbox',{name:'Osaka Science Museum',exact:true}).isChecked(),true);
 await post.getByText(noteText,{exact:true}).waitFor();
 assert.equal(await journal.getByRole('form').count(),0);
 await post.getByRole('button',{name:'Edit note',exact:true}).click();
 assert.equal(await dayTitle.inputValue(),'Museum day');
 await dayTitle.fill('Unsaved edit');
 await journal.getByRole('button',{name:'Cancel',exact:true}).click();
 await post.getByRole('heading',{name:'Museum day',exact:true}).waitFor();
 assert.equal(await journal.getByRole('form').count(),0);
 await post.getByRole('button',{name:'Edit note',exact:true}).click();
 assert.equal(await dayTitle.inputValue(),'Museum day');
 assert.equal(await page.getByRole('textbox',{name:'Day note (optional)'}).inputValue(),noteText);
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
 await page.getByRole('button',{name:'Start trip'}).click();
 await page.getByText('Where did you go today?',{exact:true}).click();
 assert.equal(await page.getByRole('checkbox',{name:'Osaka Castle',exact:true}).isChecked(),false);
 await page.getByRole('button',{name:'Mark day reviewed'}).click();
 assert.equal(await page.getByRole('checkbox',{name:'Osaka Castle',exact:true}).isChecked(),false);
 await page.getByRole('button',{name:'Next day'}).click();
 await page.getByText('Review this day',{exact:true}).click();
 await page.getByText('When it’s 2025-11-16 or later, you can record the stops you actually visited.',{exact:true}).waitFor();
 assert.equal(await page.getByRole('checkbox').count(),0);
});


test('Spending edits the same short daily note as the trip, without adding an expense',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});
 await page.addInitScript(()=>{
  const key='wander.pip.itineraries.v1';
  if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify([{id:'note-trip',destination:'Osaka',name:'Garden day',source:'manual',currency:'JPY',budget:0,startDate:'2025-11-15',days:[{id:'note-day',day:1,items:[]}]}]));
 });
 await page.goto(base+'/trip?plan=note-trip&spendingDate=2025-11-15#trip-spending');
 const entry=page.locator('.ww-spending-day-note');
 const form=entry.getByRole('form',{name:'Daily note'});
 await entry.getByRole('button',{name:'Add note',exact:true}).click();
 assert.equal(await form.getByLabel('Note title (optional)').getAttribute('maxlength'),'40');
 assert.equal(await form.getByLabel('Day note (optional)').getAttribute('maxlength'),'300');
 await form.getByLabel('Note title (optional)').fill('A happy day');
 await form.getByLabel('Day note (optional)').fill('I saw a beautiful flower.');
 await form.getByRole('button',{name:'Save day note'}).click();
 await entry.getByText('Day note saved.',{exact:true}).waitFor();
 assert.equal(await form.count(),0);
 await entry.getByText('I saw a beautiful flower.',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Spending on 2025-11-15',exact:true}).getAttribute('aria-description'),'Has a day note');
 const spendingBefore=await page.getByLabel('Selected day expenses',{exact:true}).innerText();
 await page.getByRole('link',{name:'Garden day · Osaka',exact:true}).click();
 await page.getByRole('button',{name:'Start trip'}).click();
 await page.getByText('Review this day',{exact:true}).click();
 const tripNote=page.getByRole('region',{name:'Travel note for the selected day',exact:true});
 await tripNote.getByRole('article').getByText('I saw a beautiful flower.',{exact:true}).waitFor();
 assert.equal(await tripNote.getByRole('form').count(),0);
 await tripNote.getByRole('button',{name:'Edit note',exact:true}).click();
 const same=page.getByRole('form',{name:'Daily note'});
 assert.equal(await same.getByLabel('Note title (optional)').inputValue(),'A happy day');
 await same.getByLabel('Day note (optional)').fill('It was a pink flower.');
 await same.getByRole('button',{name:'Save day note'}).click();
 await page.getByText('Day note saved.',{exact:true}).waitFor();
 await page.goBack();
 await entry.getByText('It was a pink flower.',{exact:true}).waitFor();
 await entry.getByRole('button',{name:'Edit note',exact:true}).click();
 assert.equal(await form.getByLabel('Day note (optional)').inputValue(),'It was a pink flower.');
 await entry.getByRole('button',{name:'Delete note',exact:true}).click();
 await entry.getByRole('button',{name:'Keep note',exact:true}).click();
 assert.equal(await form.getByLabel('Day note (optional)').inputValue(),'It was a pink flower.');
 await entry.getByRole('button',{name:'Delete note',exact:true}).click();
 await entry.getByRole('button',{name:'Confirm delete note',exact:true}).click();
 await entry.getByText('Day note deleted.',{exact:true}).waitFor();
 assert.equal(await form.count(),0);
 await entry.getByRole('button',{name:'Add note',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Spending on 2025-11-15',exact:true}).getAttribute('aria-description'),null);
 assert.equal(await page.getByLabel('Selected day expenses',{exact:true}).innerText(),spendingBefore);
});

test('on the 13th, backfill the 11th on an archived trip and the 12th without a trip',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844},timezoneId:'Australia/Melbourne'});
 await page.clock.setFixedTime(new Date('2026-12-13T01:00:00Z'));
 await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
 await page.addInitScript(()=>{
  if(sessionStorage.getItem('retro-note-fixture'))return;
  sessionStorage.setItem('retro-note-fixture','yes');
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'archived-note',name:'Osaka adventure',destination:'Osaka',startDate:'2026-12-11',budget:0,currency:'JPY',source:'manual',days:[{id:'one',day:1,items:[]}]}]));
  localStorage.setItem('wander.trip.lifecycle.v1.archived-note',JSON.stringify({stage:'finished',notes:[],visits:[],reviewedDates:['2026-12-11'],finishedOn:'2026-12-11',report:{from:'2026-12-11',to:'2026-12-11',days:1,planned:0,unconfirmed:0}}));
 });
 await page.goto(base+'/trip#trip-spending');
 const calendar=page.getByRole('region',{name:'Monthly spending calendar'});
 const note=calendar.getByRole('region',{name:'Travel note for the selected day'});
 const day=d=>calendar.getByRole('button',{name:'Spending on 2026-12-'+d,exact:true});
 const write=async(d,body)=>{
  await day(d).click();
  assert.equal(await calendar.locator('.ww-calendar-selected-heading time').getAttribute('datetime'),'2026-12-'+d);
  await note.getByRole('button',{name:'Add note',exact:true}).click();
  await note.getByLabel('Day note (optional)').fill(body);
  await note.getByRole('button',{name:'Save day note'}).click();
  await note.getByText('Day note saved.',{exact:true}).waitFor();
  await note.getByText(body,{exact:true}).waitFor();
  assert.equal(await note.getByRole('form').count(),0);
  assert.equal(await day(d).getAttribute('aria-description'),'Has a day note');
 };
 await write('11','The archive can still receive a day note.');
 await write('12','Personal note without a trip.');
 await day('14').click();
 assert.equal(await note.getByRole('form',{name:'Daily note'}).count(),0);
 await page.reload();
 await day('12').click();
 await note.getByText('Personal note without a trip.',{exact:true}).waitFor();
 await day('11').click();
 await note.getByText('The archive can still receive a day note.',{exact:true}).waitFor();
 const records=await page.evaluate(()=>({
  archive:JSON.parse(localStorage.getItem('wander.trip.lifecycle.v1.archived-note')),
  separate:JSON.parse(localStorage.getItem('wander.trip.lifecycle.v1.__spending_date_notes__')),
  expenses:JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')||'{}').expenses??[]
 }));
 assert.equal(records.archive.stage,'finished');
 assert.deepEqual(records.archive.reviewedDates,['2026-12-11']);
 assert.deepEqual(records.archive.notes.map(n=>n.date),['2026-12-11']);
 assert.deepEqual(records.separate.notes.map(n=>n.date),['2026-12-12']);
 assert.equal(records.expenses.length,0);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

test('Selected day has one Notes entry beside expenses and collapses its editor after saving',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1460,height:900},timezoneId:'Australia/Melbourne'});
 await page.clock.setFixedTime(new Date('2026-12-13T01:00:00Z'));
 await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
 await page.addInitScript(()=>{
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',currencyManual:true,expenses:[]}));
  const fixture={destination:'Osaka',currency:'JPY',source:'manual',startDate:'2026-12-12',budget:0,days:[{items:[]}]};
  if(localStorage.getItem('wander.pip.itineraries.v1')===null)localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([
   {...fixture,id:'long-plan',name:'Osaka trip with a very long saved trip name for a crowded calendar column'},
   {...fixture,id:'other-plan',name:'Another Osaka plan'},
  ]));
 });
 await page.goto(base+'/trip?spendingDate=2026-12-11#trip-spending');
 const tracker=page.getByRole('region',{name:'Daily log',exact:true});
 const calendar=page.getByRole('region',{name:'Monthly spending calendar'});
 const note=calendar.getByRole('region',{name:'Travel note for the selected day'});
 const expenseSummary=calendar.getByLabel('Selected day expenses',{exact:true});
 const expense=tracker.getByRole('form',{name:'Log an expense'});
 const date=tracker.getByLabel('Log date');
 await note.getByRole('button',{name:'Add note',exact:true}).waitFor();
 assert.equal(await tracker.getByRole('tab').count(),0);
 assert.equal(await tracker.getByRole('region',{name:'Travel note for the selected day'}).count(),0);
 assert.equal(await date.inputValue(),'2026-12-11');
 for(const width of [1460,390]){
  await page.setViewportSize({width,height:900});
  const [n,e]=await Promise.all([note.boundingBox(),expenseSummary.boundingBox()]);
  assert.ok(n&&e,'both daily panels are visible');
  if(width>1000)assert.ok(n.x>=e.x+e.width&&Math.abs(n.y-e.y)<4,'notes sit beside expenses');
  else assert.ok(n.y>=e.y+e.height&&Math.abs(n.x-e.x)<4,'notes stack below expenses on mobile');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }
 await date.fill('2026-12-12');
 await calendar.getByRole('button',{name:'Spending on 2026-12-12',exact:true}).waitFor();
 assert.equal(await calendar.getByRole('button',{name:'Spending on 2026-12-12',exact:true}).getAttribute('aria-pressed'),'true');
 await note.getByRole('button',{name:'Add note',exact:true}).click();
 await note.getByLabel('Note title (optional)').fill('Afternoon walk');
 await note.getByLabel('Day note (optional)').fill('Quiet walk after lunch');
 await note.getByRole('button',{name:'Save day note',exact:true}).click();
 await note.getByText('Day note saved.',{exact:true}).waitFor();
 await note.getByText('Quiet walk after lunch',{exact:true}).waitFor();
 const post=note.getByRole('article');
 const editNote=note.getByRole('button',{name:'Edit note',exact:true});
 for(const width of [1460,1200,390,320]){
  await page.setViewportSize({width,height:900});
  assert.equal(await calendar.locator('.ww-calendar-selected-heading time').getAttribute('datetime'),'2026-12-12');
  assert.equal(await post.locator('time').count(),0,'the selected-day heading supplies the date');
  assert.deepEqual(await post.locator('h4,p').allTextContents(),['Afternoon walk','Quiet walk after lunch']);
  assert.equal(await post.getByRole('button').count(),0,'edit stays outside the post');
  assert.equal((await editNote.textContent()).trim(),'','no Edit text to wrap');
  assert.equal(await editNote.locator('svg').count(),1);
  const box=await editNote.boundingBox();
  assert.ok(box&&box.width>=44&&box.height>=44,'pencil stays an accessible tap target');
  assert.ok(await note.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'note does not overflow');
  const selector=note.getByRole('combobox',{name:'Note for',exact:true});
  assert.equal(await selector.inputValue(),'long-plan');
  const selectorFits=await selector.evaluate(el=>{const b=el.getBoundingClientRect(),parent=el.parentElement.getBoundingClientRect();return b.left>=parent.left&&b.right<=parent.right+1;});
  assert.ok(selectorFits,'long trip name stays inside the trip selector');
 }
 assert.equal(await note.getByRole('form').count(),0);
 await editNote.click();
 assert.equal(await note.getByLabel('Day note (optional)').inputValue(),'Quiet walk after lunch');
 await note.getByRole('button',{name:'Cancel',exact:true}).click();
 await note.getByText('Quiet walk after lunch',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')).expenses.length),0);
 assert.equal(await expense.getByLabel('Expense amount').inputValue(),'');
});

test('future days are for planning: Daily log blocks new actual records and accepts corrections to today',async t=>{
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
 await tracker.getByText(/This date hasn’t happened yet/).waitFor();
 assert.equal(await tracker.getByRole('form',{name:'Log an expense',exact:true}).count(),0);
 assert.equal(await page.getByRole('button',{name:'Add note',exact:true}).count(),0);
 // The submit handler must also reject a script-triggered submit, not just hide the controls.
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
 await form.getByLabel('Purchase name',{exact:true}).fill('Coffee today');
 await form.getByLabel('Expense amount',{exact:true}).fill('4');
 await form.getByRole('button',{name:'Add expense',exact:true}).click();
 assert.deepEqual((await read()).map(e=>e.day),['2026-12-13','2026-12-13']);
 await calendar.getByRole('button',{name:'Spending on 2026-12-14',exact:true}).click();
 await page.getByRole('link',{name:'Tomorrow plan · Melbourne',exact:true}).click();
 await page.getByRole('heading',{name:'Day 1 · 2026-12-14'}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Add stop',exact:true}).isEnabled(),true);
});
