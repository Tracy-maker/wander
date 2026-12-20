const test=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname));
const savedTrip=i=>({id:'capacity-'+i,name:'QA saved trip '+i,source:'manual',destination:'Tokyo',
 startDate:'2027-05-15',currency:'JPY',budget:0,days:[{items:[]}]});
const panel=p=>p.getByRole('complementary',{name:'Pip travel assistant'});
const wizard=p=>panel(p).getByRole('region',{name:'Plan a trip with Pip'});
const button=(p,name)=>p.getByRole('button',{name,exact:true});
async function setup(t,width,count){
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:860},reducedMotion:'reduce'});
 page.setDefaultTimeout(12000);
 const {DEVICE_TRIP_LIMIT,itineraryKey}=await import('../../src/utils/pipItinerary.mjs');
 const rows=Array.from({length:count(DEVICE_TRIP_LIMIT)},(_,i)=>savedTrip(i+1));
 await page.addInitScript(({key,rows})=>{
  if(!sessionStorage.getItem('pip-capacity-seeded')){
   sessionStorage.setItem('pip-capacity-seeded','yes');
   localStorage.setItem(key,JSON.stringify(rows));
   // Preserve the legacy total-storage cases with nine older archived trips.
   for(const row of rows.slice(2,11))localStorage.setItem('wander.trip.lifecycle.v1.'+row.id,JSON.stringify({
    stage:'finished',finishedOn:'2027-05-15',report:{from:'2027-05-15',to:'2027-05-15',days:1,planned:0,unconfirmed:0}
   }));
  }
 },{key:itineraryKey,rows});
 const calls=[];
 const draft={destination:'Tokyo',currency:'JPY',budget:10000,days:[{items:[{title:'Riverside walk',time:'Morning',estimate:0}]}]};
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==new URL(base).origin)return route.abort();
  if(url.pathname!=='/api/travel-agent')return route.continue();
  const {question}=route.request().postDataJSON();
  calls.push(question);
  return route.fulfill({json:question==='Draft a trip to Tokyo with JPY 10000 as my budget.'
   ?{answer:'Your Tokyo draft is ready.',itinerary:draft}:{answer:'I can help you explore Shenyang.'}});
 });
 const read=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'[]'),itineraryKey);
 return {page,rows,calls,cap:DEVICE_TRIP_LIMIT,itineraryKey,read};
}
async function send(page,question){
 await panel(page).getByRole('textbox',{name:'Ask Pip'}).fill(question);
 await button(panel(page),'Send').click();
}
for(const width of [390,1280])test('Pip explains a full trip shelf before planning, preserves city chat, and reopens after a deletion at '+width,async t=>{
 const {page,rows,calls,cap,read}=await setup(t,width,n=>n);
 await page.goto(base+'/trip');
 await button(page,'Ask Pip').click();
 await send(page,'Plan a trip');
 const limit='You already have '+cap+' saved trips on this device. Delete one in My Trip before planning a new trip.';
 await panel(page).getByText(limit,{exact:false}).waitFor();
 assert.equal(await wizard(page).count(),0);
 await send(page,'Plan a trip');
 await panel(page).getByText(limit,{exact:false}).nth(1).waitFor();
 assert.equal(await wizard(page).count(),0);
 await send(page,'Draft a trip to Tokyo with JPY 10000 as my budget.');
 await panel(page).getByText(limit,{exact:false}).nth(2).waitFor();
 assert.equal(await wizard(page).count(),0);
 assert.deepEqual(calls,[]);
 assert.deepEqual(await read(),rows);
 await send(page,'Shenyang');
 await panel(page).getByText('I can help you explore Shenyang.',{exact:false}).waitFor();
 await send(page,'Suggest places for my trip to Shenyang');
 await panel(page).getByText('I can help you explore Shenyang.',{exact:false}).nth(1).waitFor();
 assert.deepEqual(calls,['Shenyang','Suggest places for my trip to Shenyang']);
 assert.deepEqual(await read(),rows);
 await panel(page).getByRole('link',{name:/^Manage trips in My Trip/}).last().click();
 await page.getByRole('link',{name:/QA saved trip 1$/}).click();
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Settings',exact:true}).click();
 page.once('dialog',dialog=>dialog.accept());
 await button(page,'Delete plan').click();
 await page.waitForURL('**/trip/pip/capacity-2');
 assert.deepEqual(await read(),rows.slice(1));
 await page.goto(base+'/trip');
 await button(page,'Ask Pip to plan').click();
 await wizard(page).getByRole('heading',{name:'Where are you leaving from?'}).waitFor();
 assert.deepEqual(calls,['Shenyang','Suggest places for my trip to Shenyang']);
});
test('Pip preserves a reviewed draft when the last slot is taken before Save',async t=>{
 const {page,rows,calls,cap,itineraryKey,read}=await setup(t,390,n=>n-1);
 await page.goto(base+'/trip');
 await button(page,'Ask Pip').click();
 const question='Draft a trip to Tokyo with JPY 10000 as my budget.';
 await send(page,question);
 await page.waitForURL('**/trip/draft/*');
 await button(page,'Save to My Trip').waitFor();
 const last=savedTrip(cap);
 await page.evaluate(({key,last})=>localStorage.setItem(key,JSON.stringify([...JSON.parse(localStorage.getItem(key)),last])),{key:itineraryKey,last});
 await page.getByRole('region',{name:'Trip draft',exact:true}).getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
 await button(page,'Save to My Trip').click();
 await page.getByRole('alert').filter({hasText:'Your draft is still here.'}).waitFor();
 assert.deepEqual(await read(),[...rows,last]);
 await page.evaluate(({key,id})=>localStorage.setItem(key,JSON.stringify(JSON.parse(localStorage.getItem(key)).filter(trip=>trip.id!==id))),{key:itineraryKey,id:last.id});
 await button(page,'Save to My Trip').click();
 await page.getByRole('status').filter({hasText:'Trip saved'}).waitFor();
 assert.equal((await read()).length,cap);
 assert.deepEqual((await read()).slice(1),rows);
 assert.deepEqual(calls,[question]);
});
