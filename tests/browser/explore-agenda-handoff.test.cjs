const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
const origin=new URL(base);
if(!['localhost','127.0.0.1'].includes(origin.hostname))throw Error('Local server required');

for(const width of [390,1280])test('Explore opens Agenda for the selected public city only on click at '+width,async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
 try{
  const page=await browser.newPage({viewport:{width,height:840}});
  await page.clock.setFixedTime(new Date('2026-12-17T01:00:00Z'));
  await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:(_ok,err)=>err({code:1})}}));
  const queries=[];
  await page.route('**/*',r=>{
   const url=new URL(r.request().url());
   if(url.origin!==origin.origin)return r.abort();
   if(url.pathname==='/api/events'){
    queries.push(Object.fromEntries(url.searchParams));
    return r.fulfill({json:{events:[],holidays:[],sources:[],partial:false}});
   }
   if(url.pathname.startsWith('/api/'))return r.fulfill({json:{places:[]}});
   return r.continue();
  });
  const openAgenda=page.getByRole('link',{name:'Events & holidays',exact:true});
  await page.goto(base+'/attractions?destination=Tokyo%2C+Japan&lat=35.6762&lng=139.6503');
  await openAgenda.waitFor();
  assert.equal(queries.length,0);
  // Lazy Explore styles can land after the link first becomes visible.
  // Require the complete touch target to render, not a transient unstyled
  // box. The final geometry assertion below is unchanged.
  await page.waitForFunction(()=>{
   const link=document.querySelector('.ww-explore-agenda-link');
   if(!(link instanceof HTMLElement))return false;
   const r=link.getBoundingClientRect();
   return getComputedStyle(link).display==='inline-flex'&&r.x>=0&&r.right<=innerWidth&&r.height>=44;
  },null,{timeout:5000});
  const onPage=await openAgenda.boundingBox();
  assert.ok(onPage&&onPage.x>=0&&onPage.x+onPage.width<=width&&onPage.height>=44);
  const request=page.waitForRequest(req=>new URL(req.url()).pathname==='/api/events');
  await openAgenda.click();
  const city=new URL((await request).url()).searchParams;
  assert.equal(city.get('country'),'JP');
  assert.equal(city.get('zone'),'Asia/Tokyo');
  assert.equal(city.get('city'),'Tokyo');
  await page.goBack();
  await openAgenda.waitFor();
  await page.goto(base+'/attractions');
  await page.getByText('Location permission denied. Search for a city to explore.',{exact:true}).waitFor();
  await page.getByLabel('City or coordinates',{exact:true}).fill('35.6762, 139.6503');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.ww-discovery-area-name')?.textContent.includes('139.6503'));
  assert.equal(await openAgenda.count(),0);
 }finally{await browser.close();}
});
