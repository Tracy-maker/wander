const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
const city={name:'Metz',country:'FR',lat:49.1193,lng:6.1757,zone:'Europe/Paris'};
const day='2026-12-19';
const title='Spectacle - Julien Strelzyk - Best Of';
for(const width of [390,1280])test('Agenda displays an ingested tourism event and labels its publisher at '+width,{skip:!process.env.TEST_DATATOURISME_SERVER_CLOCK},async()=>{
 const b=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
 try{
  const p=await b.newPage({viewport:{width,height:850},timezoneId:city.zone});
  await p.clock.setFixedTime(new Date(day+'T10:00:00Z'));
  await p.addInitScript(value=>localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({primary:value,manual:true})),city);
  await p.route('**/*',r=>{const u=new URL(r.request().url());
   if(u.origin!==base.origin)return r.abort();
   if(u.pathname==='/api/city-guide')return r.fulfill({json:{places:[],cities:[]}});
   return r.continue();
  });
  const response=p.waitForResponse(r=>new URL(r.url()).pathname==='/api/events'&&
   /Metz/.test(new URL(r.url()).searchParams.get('city')||'')&&r.status()===200);
  await p.goto(base.origin+'/events');
  const feed=await (await response).json();
  const witness=feed.events.find(row=>row.title===title&&row.source==='DATAtourisme (open-data snapshot)');
  assert.equal(witness?.start,day,'The real local gateway must return the dated French witness');
  assert.equal(witness?.end,day);
  // The fixture is a real recorded calendar; simulate server time for ordinary
  // CI reruns after the dated snapshot expires, never patch the HTTP response.
  const card=p.getByRole('article').filter({has:p.getByRole('heading',{name:title,exact:true})});
  await card.getByRole('button',{name:'Details for '+title}).click();
  await card.getByText('Listing source: DATAtourisme (open-data snapshot)').waitFor();
  assert.equal(new URL(await card.getByRole('link',{name:'Tourism office website'}).getAttribute('href')).hostname,'www.tourisme-metz.com');
  await card.getByRole('link',{name:'Search for event'}).waitFor();
 } finally {await b.close();}
});
