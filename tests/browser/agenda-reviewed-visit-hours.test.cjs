const assert=require('node:assert/strict');
const {test}=require('node:test');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
if(!['localhost','127.0.0.1'].includes(base.hostname))throw Error('Use a local browser build');
const city={name:'Melbourne, Australia',country:'AU',zone:'Australia/Melbourne',lat:-37.8136,lng:144.9631};
const now=new Date('2026-12-24T01:00:00Z');
for(const width of [390,1280])test('reviewed actual exhibition hours allow open dates but hide closed date at '+width,async()=>{
 const {reviewedVisitScheduleProvider}=await import('../../server/events/reviewed-visit-schedules.mts');
 const browser=await chromium.launch(process.env.TEST_CHROMIUM_EXECUTABLE?{executablePath:process.env.TEST_CHROMIUM_EXECUTABLE}:{});
 try{
  const page=await browser.newPage({viewport:{width,height:870},timezoneId:city.zone});
  page.setDefaultTimeout(10000);
  await page.clock.setFixedTime(now);
  await page.addInitScript(city=>localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({primary:city,manual:true})),city);
  await page.route('**/*',async r=>{
   const u=new URL(r.request().url());
   if(u.origin!==base.origin)return r.abort();
   if(u.pathname==='/api/events'){
    const p=u.searchParams;
    const job=reviewedVisitScheduleProvider({city:p.get('city'),country:p.get('country'),zone:p.get('zone'),
     point:{lat:Number(p.get('lat')),lng:Number(p.get('lng'))},from:p.get('from'),to:p.get('to')},now);
    return r.fulfill({json:{sources:job?[job.name]:[],events:job?.run().events??[]}});
   }
   if(u.pathname.startsWith('/api/'))return r.fulfill({json:{places:[],cities:[]}});
   return r.continue();
  });
  await page.goto(base.origin+'/events');
  await page.getByRole('heading',{name:'NGV Triennial 2026',exact:true}).waitFor();
  await page.getByText('10:00–17:00',{exact:false}).first().waitFor();
  const save=page.getByRole('button',{name:'Save NGV Triennial 2026',exact:true});
  await save.click();
  await page.getByRole('button',{name:'Unsave NGV Triennial 2026',exact:true}).waitFor();
  await page.getByRole('button',{name:/^2026-12-25 ·/}).click();
  assert.equal(await page.getByRole('heading',{name:'NGV Triennial 2026',exact:true}).count(),0);
  await page.getByRole('button',{name:/^2026-12-26 ·/}).click();
  await page.getByRole('heading',{name:'NGV Triennial 2026',exact:true}).waitFor();
 }finally{await browser.close();}
});
