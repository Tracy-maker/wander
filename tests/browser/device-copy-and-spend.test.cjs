const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');
const ownerKeys=['wander.pip.itineraries.v1','wanderwhiz.trip.v1','wander.trip.lifecycle.v1.tokyo'];
const today='2026-12-14',tomorrow='2026-12-15';
async function readDownload(file){
 const stream=await file.createReadStream(),chunks=[];
 for await(const chunk of stream)chunks.push(chunk);
 return Buffer.concat(chunks).toString();
}
async function setup(t,width){
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:850},timezoneId:'Australia/Melbourne',acceptDownloads:true,isMobile:width<500,hasTouch:width<500});
 const dataRequests=[];
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==new URL(base).origin||url.pathname.startsWith('/api/')){
   if(url.hostname!=='fonts.googleapis.com'||url.pathname!=='/css2')dataRequests.push(url.href);
   return route.abort();
  }
  return route.continue();
 });
 await page.clock.setFixedTime(new Date('2026-12-14T02:00:00Z'));
 await page.addInitScript(({ownerKeys,today,tomorrow})=>{
  if(sessionStorage.getItem('seed-backup-spending-audit'))return;
  sessionStorage.setItem('seed-backup-spending-audit','yes');
  localStorage.setItem(ownerKeys[0],JSON.stringify([
   {id:'tokyo',name:'Audit Tokyo',destination:'Tokyo',startDate:today,currency:'JPY',budget:0,budgetIntent:'free',days:[{id:'one',items:[]}],conversation:[{role:'You',text:'PRIVATE CHAT FIXTURE'}]},
   {id:'osaka',name:'Unrelated Osaka',destination:'Osaka',startDate:today,currency:'JPY',budget:3000,days:[{id:'one',items:[]}]},
  ]));
  localStorage.setItem(ownerKeys[1],JSON.stringify({currency:'JPY',currencyManual:true,expenses:[
   {id:'correct',name:'Coffee receipt',category:'Food',amount:200,currency:'JPY',day:today,itineraryId:'tokyo'},
   {id:'future',name:'Wrong-date receipt',category:'Food',amount:8800,currency:'JPY',day:tomorrow,itineraryId:'tokyo'},
   {id:'other',name:'Osaka fixture receipt',category:'Food',amount:1300,currency:'JPY',day:today,itineraryId:'osaka'},
  ]}));
  localStorage.setItem(ownerKeys[2],JSON.stringify({stage:'finished',finishedOn:today,report:{from:today,to:today,days:1,planned:0,unconfirmed:0},notes:[{id:'note',title:'Private old note',text:'LEGACY NOTE FIXTURE',date:today}]}));
  localStorage.setItem('firebase:authUser:audit-fixture','SIGN-IN FIXTURE');
  localStorage.setItem('unrelated-storage','UNRELATED FIXTURE');
 },{ownerKeys,today,tomorrow});
 return {page,dataRequests};
}
for(const width of [390,1280])test('guest device export preserves the original device and excludes login and Pip records at '+width,async t=>{
 const {page,dataRequests}=await setup(t,width);
 await page.goto(base+'/privacy');
 const read=()=>page.evaluate(keys=>keys.map(k=>localStorage.getItem(k)),[...ownerKeys,'firebase:authUser:audit-fixture','unrelated-storage']);
 const before=await read();
 const [file]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download device copy',exact:true}).click()]);
 const raw=await readDownload(file),backup=JSON.parse(raw);
 assert.equal(file.suggestedFilename(),'wanderwhiz-device-copy.json');
 assert.deepEqual(Object.keys(backup.entries).sort(),[...ownerKeys].sort());
 assert.equal(backup.schema,1);
 assert.match(raw,/LEGACY NOTE FIXTURE/);
 assert.doesNotMatch(raw,/PRIVATE CHAT FIXTURE|SIGN-IN FIXTURE|UNRELATED FIXTURE|conversation/);
 const trips=JSON.parse(backup.entries[ownerKeys[0]]);
 assert.equal(trips[0].budgetIntent,'free');
 const expenses=JSON.parse(backup.entries[ownerKeys[1]]).expenses;
 assert.deepEqual(expenses.map(e=>e.day),[today,tomorrow,today]);
 assert.deepEqual(await read(),before);
 await page.getByText('Device copy downloaded. Keep this file somewhere private.',{exact:true}).waitFor();
 const clear=page.getByRole('button',{name:'Clear travel data on this device',exact:true});
 await clear.click();
 await page.getByRole('button',{name:'Cancel',exact:true}).click();
 assert.deepEqual(await read(),before);
 assert.deepEqual(dataRequests,[]);
 await page.evaluate(key=>localStorage.setItem(key,'{"damaged":['),ownerKeys[1]);
 await page.getByRole('button',{name:'Download device copy',exact:true}).click();
 await page.getByText(/A saved record could not be read/).waitFor();
 assert.equal((await read())[1],'{"damaged":[');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

for(const width of [390,1280])test('future-dated legacy receipt stays editable but excluded from actual spending and exports at '+width,async t=>{
 const {page}=await setup(t,width);
 const read=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)).expenses,ownerKeys[1]);
 await page.goto(base+'/trip/pip/tokyo');
 await page.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'My Memories',exact:true}).click();
 const report=page.getByRole('region',{name:'Trip summary',exact:true});
 await report.getByText('Planned budget: Free activities only',{exact:true}).waitFor();
 await report.getByRole('link',{name:'Export from Overview',exact:true}).click();
 const [summary]=await Promise.all([page.waitForEvent('download'),page.getByRole('region',{name:'Trip status',exact:true}).getByRole('button',{name:'Download trip summary',exact:true}).click()]);
 const reportText=await readDownload(summary);
 assert.match(reportText,/Planned budget: Free activities only/);
 assert.match(reportText,/200 JPY/);
 assert.doesNotMatch(reportText,/8,800|1,300|LEGACY NOTE FIXTURE|2026-12-15/);
 await page.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'My Memories',exact:true}).click();
 await report.getByRole('link',{name:'See linked trip spending',exact:true}).click();
 const compare=page.getByRole('region',{name:'Budget compared with linked expenses'});
 await compare.getByText(/One future-dated entry is excluded/).waitFor();
 assert.match(await compare.innerText(),/Linked spending in JPY: ¥200/);
 const unmodified=(await read()).find(e=>e.id==='future');
 assert.equal(unmodified.day,tomorrow);
 const [csv]=await Promise.all([page.waitForEvent('download'),compare.getByRole('button',{name:'Download linked expenses CSV',exact:true}).click()]);
 const rawCsv=await readDownload(csv);
 assert.match(rawCsv,/Coffee receipt/);
 assert.doesNotMatch(rawCsv,/Wrong-date receipt|Osaka fixture receipt/);
 await compare.getByRole('link',{name:'Log an expense for this trip: Audit Tokyo',exact:true}).click();
 const log=page.getByRole('form',{name:'Log an expense',exact:true});
 assert.equal(await log.getByLabel('Expense itinerary',{exact:true}).inputValue(),'tokyo');
 const spent=page.getByRole('group',{name:'Recorded totals in original currencies'});
 assert.match(await spent.innerText(),/1,500 JPY/);
 assert.doesNotMatch(await spent.innerText(),/10,300/);
 const spendingViews=page.getByRole('navigation',{name:'Daily Spending views'});
 await spendingViews.getByRole('link',{name:'Trip Budgets'}).click();
 await page.getByRole('combobox',{name:'Trip for budget',exact:true}).selectOption('osaka');
 await page.getByRole('link',{name:'Log an expense for this trip: Unrelated Osaka',exact:true}).click();
 assert.equal(await log.getByLabel('Expense itinerary',{exact:true}).inputValue(),'osaka');
 await page.getByRole('link',{name:'Log an expense',exact:true}).click();
 assert.equal(await log.getByLabel('Expense itinerary',{exact:true}).inputValue(),'@choose');
 await page.getByRole('navigation',{name:'My Trip sections',exact:true}).getByRole('link',{name:'Daily Spending',exact:true}).click();
 assert.equal(await log.getByLabel('Expense itinerary',{exact:true}).inputValue(),'@choose');
 const calendar=page.getByRole('region',{name:'Monthly spending calendar',exact:true});
 await calendar.getByRole('button',{name:'Spending on '+tomorrow,exact:true}).click();
 await calendar.getByText('These future-dated entries are not counted as actual spending. Edit the date to correct them.').waitFor();
 assert.deepEqual((await read()).find(e=>e.id==='future'),unmodified);
 await calendar.getByRole('button',{name:'Edit expense Wrong-date receipt',exact:true}).click();
 const editor=calendar.getByRole('form',{name:'Edit expense',exact:true});
 assert.equal(await editor.getByRole('button',{name:'Save changes',exact:true}).isEnabled(),false);
 await editor.getByLabel('Expense date',{exact:true}).fill(today);
 await editor.getByRole('button',{name:'Save changes',exact:true}).click();
 await calendar.getByRole('button',{name:'Edit expense Wrong-date receipt',exact:true}).waitFor();
 assert.deepEqual((await read()).find(e=>e.id==='future'),{...unmodified,day:today});
 assert.match(await spent.innerText(),/10,300 JPY/);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});
