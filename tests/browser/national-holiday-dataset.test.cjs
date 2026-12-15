const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const origin=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(origin).hostname))throw Error('Local test server required.');

const samples=[
 ['Tallinn','Estonia','EE','Europe/Tallinn',59.437,24.754,1280,'2026-12-24','Christmas Eve','www.eesti.ee'],
 ['Accra','Ghana','GH','Africa/Accra',5.56,-0.205,390,'2026-12-04',"Farmers' Day",'www.mint.gov.gh'],
];
for(const [name,label,country,zone,lat,lng,width,day,holiday,source] of samples){
 test(`${name} shows nationally reviewed holidays when event sources fail (${width}px)`,async t=>{
  const browser=await chromium.launch();t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width,height:840},timezoneId:zone});
  await page.clock.setFixedTime(new Date('2026-12-15T12:00:00Z'));
  await page.addInitScript(city=>{
   localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({primary:city,manual:true}));
  },{name:`${name}, ${label}`,country,zone,lat,lng});
  await page.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.origin!==new URL(origin).origin)return route.abort();
   if(u.pathname==='/api/events')return route.fulfill({status:503,json:{error:'Fixture event data unavailable'}});
   if(u.pathname==='/api/city-guide')return route.fulfill({json:{cities:[],places:[]}});
   return route.continue();
  });
  await page.goto(origin+'/events',{waitUntil:'commit'});
  await page.getByRole('heading',{name:`${name}, ${label} · December 2026`,exact:true}).waitFor();
  await page.getByRole('button',{name:new RegExp('^'+day+'.*Public holiday: '+holiday)}).click();
  const card=page.getByRole('region',{name:'Holiday information'});
  await card.getByRole('heading',{name:holiday,exact:true}).waitFor();
  assert.equal(new URL(await card.getByRole('link',{name:'Official source for '+holiday}).getAttribute('href')).hostname,source);
 });
}
