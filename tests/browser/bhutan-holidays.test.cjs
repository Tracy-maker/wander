const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');

test('Agenda shows Bhutan National Day even when the local event feed fails',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:840},timezoneId:'Asia/Thimphu'});
 await page.clock.setFixedTime(new Date('2026-12-15T04:00:00Z'));
 await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(_ok,err){err({code:1});}}}));
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.hostname==='geocoding-api.open-meteo.com')return route.fulfill({json:{results:[{name:'Thimphu',country:'Bhutan',country_code:'BT',latitude:27.47,longitude:89.63,timezone:'Asia/Thimphu'}]}});
  if(u.origin!==new URL(base).origin)return route.abort();
  if(u.pathname==='/api/city-guide')return route.fulfill({json:{cities:[],places:[]}});
  if(u.pathname==='/api/events')return route.fulfill({status:503,json:{error:'Fixture event data unavailable'}});
  return route.continue();
 });
 await page.goto(base+'/events');
 await page.getByRole('combobox',{name:'Find event city'}).fill('Thi');
 await page.getByRole('listbox',{name:'Suggested cities'}).getByRole('option',{name:'Thimphu, Bhutan',exact:true}).click();
 await page.getByRole('heading',{name:'Thimphu, Bhutan · December 2026',exact:true}).waitFor();
 await page.getByRole('button',{name:/^2026-12-17.*Public holiday: National Day/}).click();
 const card=page.getByRole('region',{name:'Holiday information'});
 await card.getByRole('heading',{name:'National Day',exact:true}).waitFor();
 await card.getByText('Public holiday · Bhutan',{exact:true}).waitFor();
 assert.match(await card.getByRole('link',{name:'Official source for National Day'}).getAttribute('href'),/^https:\/\/www\.moha\.gov\.bt\//);
});
