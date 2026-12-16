const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
const origin=new URL(base).origin;
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');

for(const width of [390,1280])test('Roubaix reviewed listing and skipped dates display in Agenda at '+width,async t=>{
 const {createEventsService}=await import('../../server/events/index.mts');
 const {planEventSources}=await import('../../server/events/providers.mts');
 const {reviewedLocalAgendaName}=await import('../../server/events/reviewed-local-agendas.mts');
 const time=new Date('2026-12-16T19:00:00Z');
 const browser=await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{});
 t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width,height:840},timezoneId:'Europe/Paris'});
 await p.clock.setFixedTime(time);
 t.mock.timers.enable({apis:['Date'],now:time});
 const discover=createEventsService({plan:range=>planEventSources(range,{}).filter(s=>s.name===reviewedLocalAgendaName)});
 const city={name:'Roubaix, France',country:'FR',zone:'Europe/Paris',lat:50.6927,lng:3.1746};
 await p.addInitScript(city=>localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({primary:city,manual:true})),city);
 await p.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.origin!==origin)return r.abort();
  if(u.pathname==='/api/city-guide')return r.fulfill({json:{cities:[],places:[]}});
  if(u.pathname==='/api/events'){
   try{return r.fulfill({json:await discover(Object.fromEntries(u.searchParams))});}
   catch(e){return r.fulfill({status:e.status||500,json:{message:'Event source unavailable'}});}
  }
  return r.continue();
 });
 await p.goto(base+'/events');
 const date=day=>p.getByRole('button',{name:new RegExp('^'+day+' · ')});
 const agenda=p.locator('.ww-month-agenda');
 const title='Exposition Hugo Laruelle - Anne Locmant';
 const card=agenda.getByRole('heading',{name:title,exact:true});
 await date('2026-12-18').click();
 await card.waitFor();
 assert.match(await date('2026-12-18').getAttribute('aria-label'),/1 known events/);
 await p.getByRole('button',{name:'Details for '+title,exact:true}).click();
 assert.match(await p.getByRole('link',{name:'View event details',exact:true}).getAttribute('href'),/openagenda\.com/);
 await p.keyboard.press('Escape');
 await date('2026-12-21').click();
 await agenda.getByText('No verified listings for this date.',{exact:true}).waitFor();
 assert.equal(await card.count(),0);
});
