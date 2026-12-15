const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');

for(const width of [390,1280])test('Agenda distinguishes unknown holiday coverage from an empty event listing at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width,height:840},timezoneId:'Asia/Thimphu'});
 await p.clock.setFixedTime(new Date('2024-12-15T04:00:00Z'));
 const city={name:'Thimphu, Thimphu District, Bhutan',country:'BT',zone:'Asia/Thimphu',lat:27.4728,lng:89.639};
 await p.addInitScript(value=>localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({primary:value,manual:true})),city);
 await p.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname==='/api/city-guide')return r.fulfill({json:{cities:[],places:[]}});
  if(u.pathname==='/api/events')return r.fulfill({json:{events:[],sources:['Fixture event source'],coverage:'single-source'}});
  return r.continue();
 });
 await p.goto(base+'/events');
 await p.getByText('Holiday dates are not verified for this location and year.',{exact:true}).waitFor();
 await p.getByText('No verified listings for today.',{exact:true}).waitFor();
 assert.equal(await p.locator('.ww-holiday-legend .ww-holiday-dot').count(),0);
 assert.equal(await p.getByText('Unmarked dates may still be holidays.',{exact:true}).count(),0);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});
test('a stored generic Indonesian Timor location offers the two distinct cities without moving it',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:390,height:840},timezoneId:'Asia/Makassar'});
 await p.clock.setFixedTime(new Date('2026-12-15T04:00:00Z'));
 const city={name:'Timor, East Nusa Tenggara, Indonesia',country:'ID',zone:'Asia/Dili',lat:-9.924,lng:124.072};
 await p.addInitScript(value=>localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({primary:value,manual:true})),city);
 const checks=[];
 await p.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname==='/api/city-guide')return r.fulfill({json:{cities:[],places:[]}});
  if(u.pathname==='/api/events'){
   checks.push([u.searchParams.get('country'),u.searchParams.get('zone')]);
   return r.fulfill({json:{events:[],sources:['Fixture event source'],coverage:'single-source'}});
  }
  return r.continue();
 });
 await p.goto(base+'/events');
 await p.getByRole('heading',{name:/^Timor, East Nusa Tenggara, Indonesia · December 2026/}).waitFor();
 await p.getByText('Timor is an island. Search Kupang for Indonesian West Timor, or Dili for Timor-Leste.',{exact:true}).waitFor();
 assert.deepEqual(checks[0],['ID','Asia/Makassar']);
});
