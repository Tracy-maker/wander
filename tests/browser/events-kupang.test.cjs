const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
const origin=new URL(base).origin;
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');

for(const width of [390,1280])test('Timor search keeps Kupang and Dili separate at '+width,async t=>{
 const {kupangSnapshot,kupangSnapshotName}=await import('../../server/events/kupang.mts');
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width,height:840},timezoneId:'Asia/Makassar'});
 await p.clock.setFixedTime(new Date('2026-12-15T04:00:00Z'));
 const queries=[];
 await p.route('**/*',async r=>{
  const u=new URL(r.request().url()),q=u.searchParams;
  if(u.origin!==origin)return r.abort();
  if(u.pathname==='/api/city-guide')return r.fulfill({json:{cities:[],places:[]}});
  if(u.pathname==='/api/events'){
   const range={city:q.get('city'),country:q.get('country'),zone:q.get('zone'),
    point:{lat:Number(q.get('lat')),lng:Number(q.get('lng'))},from:q.get('from'),to:q.get('to')};
   queries.push(range);
   const snapshot=await kupangSnapshot(range);
   return r.fulfill({json:{...snapshot,sources:snapshot.events.length?[kupangSnapshotName]:['Ticket Fairy']}});
  }
  return r.continue();
 });
 await p.goto(base+'/events');
 const select=async label=>{
  const input=p.getByLabel('Find event city');
  await input.fill('Timor');await input.press('Enter');
  const rows=p.locator('.ww-city-result');
  await rows.filter({hasText:'Kupang, West Timor, Indonesia'}).waitFor();
  await rows.filter({hasText:'Dili, Timor-Leste'}).waitFor();
  await rows.filter({hasText:label}).getByRole('button',{name:'Set travel city',exact:true}).click();
 };
 const date=day=>p.getByRole('button',{name:new RegExp('^2026-12-'+day+' · ')});
 const agenda=p.locator('.ww-month-agenda');
 const festival=agenda.getByRole('heading',{name:'Pameran Digital Pembangunan dan Festival UMKM',exact:true});
 await select('Kupang, West Timor, Indonesia');
 await date('15').click();
 await festival.waitFor();
 assert.match(await date('15').getAttribute('aria-label'),/1 known events/);
 await date('18').click();
 await agenda.getByRole('heading',{name:'NTT Bertenun 2026',exact:true}).waitFor();
 assert.match(await date('18').getAttribute('aria-label'),/2 known events/);
 await select('Dili, Timor-Leste');
 await date('18').click();
 await agenda.getByText('No verified listings for this date.',{exact:true}).waitFor();
 assert.equal(await festival.count(),0);
 assert.ok(queries.some(q=>q.city.startsWith('Kupang')&&q.country==='ID'&&q.zone==='Asia/Makassar'));
 assert.ok(queries.some(q=>q.city.startsWith('Dili')&&q.country==='TL'&&q.zone==='Asia/Dili'));
});
