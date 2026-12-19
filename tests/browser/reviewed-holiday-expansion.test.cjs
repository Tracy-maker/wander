const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
const cases=[
 [390,'Hamilton','Bermuda','BM',32.2949,-64.7814,'Atlantic/Bermuda','2026-12-28','Boxing Day','Observed holiday','www.gov.bm'],
 [1440,'Taipa','Macao','MO',22.161,113.559,'Asia/Macau','2027-02-08','Lunar New Year, Day 3','Public holiday','www.gov.mo'],
 [390,'Curepipe','Mauritius','MU',-20.314,57.52,'Indian/Mauritius','2027-09-06','Ganesh Chaturthi','Observed holiday','dha.govmu.org'],
];
for(const [width,city,display,country,latitude,longitude,timezone,day,title,kind,host] of cases)test(city+' renders a reviewed holiday despite a failed events gateway',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},timezoneId:timezone});
 page.setDefaultTimeout(6000);
 const date=new Date(day+'T08:00:00Z');
 await page.clock.setFixedTime(date);
 await page.addInitScript(({city,country,latitude,longitude,timezone})=>{
  localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({manual:true,primary:{name:city,country,lat:latitude,lng:longitude,zone:timezone}}));
 },{city,country,latitude,longitude,timezone});
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin!==base.origin)return route.abort();
  if(u.pathname==='/api/city-guide')return route.fulfill({json:{cities:[],places:[]}});
  if(u.pathname.startsWith('/api/'))return route.fulfill({status:503,json:{error:'Fixture provider unavailable'}});
  return route.continue();
 });
 await page.goto(base.origin+'/events');
 await page.getByRole('heading',{name:new RegExp('^'+city+',')}).waitFor();
 await page.getByRole('button',{name:new RegExp('^'+day+'.*'+title)}).click();
 const card=page.getByRole('region',{name:'Holiday information'});
 await card.getByRole('heading',{name:title,exact:true}).waitFor();
 assert.match((await card.locator('.ww-holiday-kind').first().innerText()).trim(),new RegExp('^'+kind));
 const href=await card.getByRole('link',{name:'Official source for '+title}).getAttribute('href');
 assert.equal(new URL(href).hostname,host);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});
