const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');

for(const width of [390,1280])test('Thimphu festival appears on its verified date with its source link at '+width,async t=>{
 const {thimphuSnapshot,thimphuSnapshotName}=await import('../../server/events/thimphu.mts');
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width,height:840},timezoneId:'Asia/Thimphu'});
 await p.clock.setFixedTime(new Date('2026-12-15T04:00:00Z'));
 const city={name:'Thimphu, Bhutan',country:'BT',zone:'Asia/Thimphu',lat:27.4728,lng:89.6393};
 await p.addInitScript(city=>localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({primary:city,manual:true})),city);
 await p.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname==='/api/city-guide')return r.fulfill({json:{cities:[],places:[]}});
  if(u.pathname==='/api/events'){
   const from=u.searchParams.get('from'),to=u.searchParams.get('to');
   const snapshot=await thimphuSnapshot({city:city.name,country:city.country,zone:city.zone,point:city,from,to});
   return r.fulfill({json:{...snapshot,sources:['Ticket Fairy',thimphuSnapshotName]}});
  }
  return r.continue();
 });

 await p.goto(base+'/events');
 const date=day=>p.getByRole('button',{name:new RegExp('^'+day+' · ')});
 const agenda=p.locator('.ww-month-agenda');
 const card=agenda.getByRole('heading',{name:'119th National Day celebration',exact:true});
 await date('2026-12-17').click();
 await card.waitFor();
 assert.match(await date('2026-12-17').getAttribute('aria-label'),/1 known events.*Public holiday: National Day/);
 await p.getByRole('region',{name:'Holiday information'}).getByRole('heading',{name:'National Day',exact:true}).waitFor();
 await p.getByText(/Local sources cover selected listings only/).waitFor();
 await p.getByRole('button',{name:'Details for 119th National Day celebration',exact:true}).click();
 assert.equal(await p.getByRole('link',{name:'View event details',exact:true}).getAttribute('href'),'https://www.bbs.bt/249484/');
 await date('2026-12-18').click();
 await agenda.getByText('No verified listings for this date.',{exact:true}).waitFor();
 assert.equal(await card.count(),0);
});
