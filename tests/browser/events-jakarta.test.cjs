const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');

for(const width of [390,1280])test('curated Jakarta activities populate date cells and preserve their official event link at '+width,async t=>{
 const {jakartaSnapshot,jakartaSnapshotName}=await import('../../server/events/jakarta.mts');
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width,height:840},timezoneId:'Asia/Jakarta'});
 const queries=[];
 await p.clock.setFixedTime(new Date('2026-12-15T04:00:00Z'));
 const city={name:'Jakarta, Jakarta Special Capital Region, Indonesia',country:'ID',zone:'Asia/Jakarta',lat:-6.2088,lng:106.8456};
 await p.addInitScript(city=>localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({primary:city,manual:true})),city);
 await p.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname==='/api/city-guide')return r.fulfill({json:{cities:[],places:[]}});
  if(u.pathname==='/api/events'){
   const from=u.searchParams.get('from'),to=u.searchParams.get('to');
   queries.push([from,to]);
   const snapshot=await jakartaSnapshot({city:city.name,country:city.country,zone:city.zone,point:city,from,to});
   return r.fulfill({json:{...snapshot,sources:['Ticket Fairy',jakartaSnapshotName]}});
  }
  return r.continue();
 });
 await p.goto(base+'/events');
 const date=day=>p.getByRole('button',{name:new RegExp('^'+day+' · ')});
 const selected=p.getByRole('region',{name:'Selected day events',exact:true});
 const card=selected.getByRole('heading',{name:'Christmas Market',exact:true});
 await card.waitFor();
 assert.match(await date('2026-12-15').getAttribute('aria-label'),/1 known events/);
 await p.getByText(/Local sources cover selected listings only/).waitFor();
 await p.getByRole('button',{name:'Details for Christmas Market',exact:true}).click();
 assert.equal(await p.getByRole('link',{name:'View event details',exact:true}).getAttribute('href'),
  'https://www.jakarta.go.id/natal/kegiatan/christmas-market/');
 await date('2026-12-20').click();
 await selected.getByRole('heading',{name:'Festival Melawai Ceria',exact:true}).waitFor();
 await selected.getByRole('heading',{name:'Isekai Run Vol.4',exact:true}).waitFor();
 await p.getByRole('button',{name:'Next event month',exact:true}).click();
 await date('2027-01-02').click();
 await card.waitFor();
 assert.match(await date('2027-01-02').getAttribute('aria-label'),/1 known events/);
 await date('2027-01-04').click();
 await selected.getByText('No verified listings for this date.',{exact:true}).waitFor();
 assert.equal(await card.count(),0);
 assert.deepEqual(queries.slice(-2),[['2026-12-01','2026-12-31'],['2027-01-01','2027-01-31']]);
});
