const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {existsSync,statSync}=require('node:fs');
const path=require('node:path');
const snapshot=require('../../server/events/data/australia-reviewed-events.json');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');
const fallback={
 Sydney:'https://whatson.cityofsydney.nsw.gov.au/events',
 Perth:'https://www.visitperth.com/events/',
 Darwin:'https://discover.darwin.nt.gov.au/local-events',
 Melbourne:'https://whatson.melbourne.vic.gov.au/things-to-do',
 Adelaide:'https://www.experienceadelaide.com.au/visit/whats-on',
 Brisbane:'https://www.brisbane.qld.gov.au/events-arts-and-culture/what-s-on-in-brisbane',
};
// Actual reviewed data and the app's real API aggregation; only unavailable
// upstream services are simulated to exercise honest partial/expiry handling.
for(const width of [390,1280])test('reviewed Australian cards and official calendar fallback at '+width,async t=>{
 const {createEventsService}=await import('../../server/events/index.mts');
 const {australiaReviewedBatch,australiaReviewedName}=await import('../../server/events/australia-reviewed.mts');
 const browser=await chromium.launch(process.env.AU_EVENT_BROWSER_EXECUTABLE?{executablePath:process.env.AU_EVENT_BROWSER_EXECUTABLE}:{});t.after(()=>browser.close());
 for(const source of snapshot.cities){
  for(const isExpired of [false,true]){
   const date=new Date(isExpired?'2027-01-06T00:00:00Z':'2026-12-29T00:00:00Z');
   const city={name:source.city+', Australia',country:'AU',zone:source.zone,lat:source.centre[0],lng:source.centre[1],holidaySubdivision:source.admin};
   const service=createEventsService({now:()=>date.getTime(),plan:(range,_env,now)=>{
    const batch=australiaReviewedBatch(range,now);
    return [{name:'Unavailable upstream',run:async()=>{throw Error('Simulated upstream outage');}},
      ...(batch.events.length?[{name:australiaReviewedName,run:async()=>batch}]:[])];
   }});
   const page=await browser.newPage({viewport:{width,height:844},timezoneId:source.zone,reducedMotion:'reduce'});
   try{
    await page.clock.setFixedTime(date);
    await page.addInitScript(value=>localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({primary:value,manual:true})),city);
    await page.route('**/*',async route=>{
     const u=new URL(route.request().url());
     if(u.origin!==new URL(base).origin)return route.abort();
     if(u.pathname==='/api/events'){
      try{return await route.fulfill({json:await service(Object.fromEntries(u.searchParams))});}
      catch(error){return route.fulfill({status:error.status||503,json:{message:error.message}});}
     }
     if(u.pathname.startsWith('/api/'))return route.fulfill({json:{cities:[],places:[]}});
     if(process.env.AU_EVENT_LOCAL_BUILD){
      const root=path.resolve(process.env.AU_EVENT_LOCAL_BUILD),file=path.resolve(root,'.'+u.pathname);
      if(!file.startsWith(root+path.sep))return route.abort();
      return route.fulfill({path:existsSync(file)&&statSync(file).isFile()?file:path.join(root,'index.html')});
     }
     return route.continue();
    });
    await page.goto(base+'/events');
    const agenda=page.getByRole('region',{name:'Selected day events'});
    await agenda.locator('a[href="'+fallback[source.city]+'"]').first().waitFor();
    if(isExpired){
     await agenda.getByText(/event listings are unavailable/).waitFor();
     assert.equal(await agenda.getByText(/Listing checked 2026-12-29/).count(),0,source.city);
    }else{
     const today=source.entries.find(e=>e.dates.includes('2026-12-29'));
     await agenda.getByRole('heading',{name:today.title,exact:true}).waitFor();
     await agenda.getByText(/Listing checked 2026-12-29\. Not a live check/).first().waitFor();
     assert.equal(await agenda.locator('a[href="'+today.url+'"]').first().isEnabled(),true);
     await agenda.getByText('Available listings are still shown.',{exact:true}).waitFor();
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),source.city);
    if(process.env.AU_EVENT_SCREENSHOTS)await page.screenshot({path:process.env.AU_EVENT_SCREENSHOTS+'/'+source.city+'-'+width+(isExpired?'-expired':'')+'.png',fullPage:true});
   }finally{await page.close();}
  }
 }
});

// On an already-open page, the reviewed evidence must disappear at the
// destination's expiry even if the user never changes the selected month.
test('open reviewed Australian month invalidates on destination day change and does not retain expired listings on outage',async t=>{
 const {createEventsService}=await import('../../server/events/index.mts');
 const {australiaReviewedBatch,australiaReviewedName}=await import('../../server/events/australia-reviewed.mts');
 const browser=await chromium.launch(process.env.AU_EVENT_BROWSER_EXECUTABLE?{executablePath:process.env.AU_EVENT_BROWSER_EXECUTABLE}:{});t.after(()=>browser.close());
 const source=snapshot.cities.find(c=>c.entries.some(e=>e.dates.includes(snapshot.expiresOn)));
 assert.ok(source,'test requires a listing on the last reviewed day');
 const localClock=new Intl.DateTimeFormat('en-CA',{timeZone:source.zone,year:'numeric',month:'2-digit',day:'2-digit'});
 let before=new Date(snapshot.expiresOn+'T12:00:00Z');
 while(localClock.format(before)!==snapshot.expiresOn)before=new Date(before.getTime()-3600000);
 let now=before;
 const service=createEventsService({now:()=>now.getTime(),plan:(range,_env,date)=>{
  const batch=australiaReviewedBatch(range,date);
  return [{name:'Unavailable upstream',run:async()=>{throw Error('Simulated upstream outage');}},
    ...(batch.events.length?[{name:australiaReviewedName,run:async()=>batch}]:[])];
 }});
 const page=await browser.newPage({viewport:{width:390,height:844},timezoneId:source.zone});t.after(()=>page.close());
 await page.clock.setFixedTime(now);
 const city={name:source.city+', Australia',country:'AU',zone:source.zone,lat:source.centre[0],lng:source.centre[1],holidaySubdivision:source.admin};
 await page.addInitScript(value=>localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({primary:value,manual:true})),city);
 let requests=0;
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin!==new URL(base).origin)return route.abort();
  if(u.pathname==='/api/events'){
   requests++;
   try{return await route.fulfill({json:await service(Object.fromEntries(u.searchParams))});}
   catch(error){return route.fulfill({status:error.status||503,json:{message:error.message}});}
  }
  if(u.pathname.startsWith('/api/'))return route.fulfill({json:{cities:[],places:[]}});
  return route.continue();
 });
 await page.goto(base+'/events');
 const agenda=page.getByRole('region',{name:'Selected day events'});
 const listing=source.entries.find(e=>e.dates.includes(snapshot.expiresOn));
 await agenda.getByRole('heading',{name:listing.title,exact:true}).waitFor();
 const initialRequests=requests;
 // Focus on the same local calendar day must not fan out new source checks.
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 assert.equal(requests,initialRequests);
 now=new Date(now.getTime()+86400000);
 await page.clock.setFixedTime(now);
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await agenda.getByText(/event listings are unavailable/).waitFor();
 assert.equal(await agenda.getByRole('heading',{name:listing.title,exact:true}).count(),0);
 assert.equal(await agenda.locator('a[href="'+fallback[source.city]+'"]').first().isVisible(),true);
 assert.ok(requests>initialRequests);
});
