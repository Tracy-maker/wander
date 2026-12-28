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
