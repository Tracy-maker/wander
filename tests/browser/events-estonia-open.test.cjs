const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');

for(const width of [390,1280])test('Tallinn Christmas Market appears across New Year with its source link at '+width,async t=>{
 const {estoniaOpenEvents,estoniaOpenName}=await import('../../server/events/estonia-open.mts');
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width,height:840},timezoneId:'Europe/Tallinn'});
 await p.clock.setFixedTime(new Date('2026-12-15T04:00:00Z'));
 const city={name:'Tallinn, Estonia',country:'EE',zone:'Europe/Tallinn',lat:59.437,lng:24.7536};
 await p.addInitScript(city=>localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({primary:city,manual:true})),city);
 await p.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname==='/api/city-guide')return r.fulfill({json:{cities:[],places:[]}});
  if(u.pathname==='/api/events'){
   const from=u.searchParams.get('from'),to=u.searchParams.get('to');
   const snapshot=await estoniaOpenEvents({city:city.name,country:city.country,zone:city.zone,point:city,from,to},new Date('2026-12-15T12:00:00Z'));
   return r.fulfill({json:{...snapshot,sources:['Ticket Fairy',estoniaOpenName]}});
  }
  return r.continue();
 });

 await p.goto(base+'/events');
 const date=day=>p.getByRole('button',{name:new RegExp('^'+day+' · ')});
 const agenda=p.locator('.ww-month-agenda');
 const card=agenda.getByRole('heading',{name:'Tallinna Jõuluturg',exact:true});
 await date('2026-12-17').click();
 await card.waitFor();
 assert.match(await date('2026-12-17').getAttribute('aria-label'),/1 known events/);
 await p.getByText(/Local sources cover selected listings only/).waitFor();
 await p.getByRole('button',{name:'Details for Tallinna Jõuluturg',exact:true}).click();
 assert.equal(await p.getByRole('link',{name:'View event details',exact:true}).getAttribute('href'),'https://christmasmarket.ee/en/');
 await p.getByRole('button',{name:'Next event month',exact:true}).click();
 await date('2027-01-06').click();
 await card.waitFor();
 await date('2027-01-07').click();
 await agenda.getByText('No verified listings for this date.',{exact:true}).waitFor();
 assert.equal(await card.count(),0);
});
