const assert=require('node:assert/strict');
const {test}=require('node:test');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
if(!['localhost','127.0.0.1'].includes(base.hostname))throw Error('Use a local browser build');
const city={name:'Tokyo, Japan',country:'JP',zone:'Asia/Tokyo',lat:35.681,lng:139.767};
for(const width of [390,1280])test('unverified date ranges are source links, not daily events at '+width,async()=>{
 const browser=await chromium.launch(process.env.TEST_CHROMIUM_EXECUTABLE?{executablePath:process.env.TEST_CHROMIUM_EXECUTABLE}:{});
 try{
  const page=await browser.newPage({viewport:{width,height:870},timezoneId:city.zone});
  page.setDefaultTimeout(9000);
  await page.clock.setFixedTime(new Date('2026-12-23T03:00:00Z'));
  await page.addInitScript(city=>localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({primary:city,manual:true})),city);
  await page.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==base.origin)return r.abort();
   if(u.pathname==='/api/events'){
    const common={venue:'Hall',url:'https://example.org/organiser',source:'Fixture',start:'2026-12-22',end:'2026-12-24',cost:'unknown'};
    return r.fulfill({json:{sources:['Fixture'],events:[
     {...common,id:'reference',title:'Ongoing exhibition',scheduleUnverified:true},
     {...common,id:'listed',title:'Named performance',listedDates:['2026-12-22','2026-12-24']}
    ]}});
   }
   if(u.pathname.startsWith('/api/'))return r.fulfill({json:{places:[],cities:[]}});
   return r.continue();
  });
  await page.goto(base.origin+'/events');
  const summary=page.getByText('More leads · dates or venue not verified',{exact:true});
  await summary.click();
  assert.equal(await page.getByRole('link',{name:'Ongoing exhibition',exact:true}).getAttribute('href'),'https://example.org/organiser');
  assert.equal(await page.getByRole('heading',{name:'Ongoing exhibition',exact:true}).count(),0);
  assert.equal(await page.getByRole('button',{name:'Save Ongoing exhibition',exact:true}).count(),0);
  assert.equal(await page.getByRole('heading',{name:'Named performance',exact:true}).count(),0);
  await page.getByRole('button',{name:/^2026-12-24 ·/}).click();
  await page.getByRole('heading',{name:'Named performance',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Save Named performance',exact:true}).count(),1);
 }finally{await browser.close()}
});
