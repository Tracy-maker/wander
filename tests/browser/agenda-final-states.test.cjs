const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local fixture required.');
for(const width of [320,390,1440])test('Agenda: exact coverage and failure copy, official link and independent holiday at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const scenarios=[
  [{events:[],sources:['Fixture A','Fixture B']},200,'No records were returned by the connected sources for this date. Other events may exist.'],
  [{events:[],coverage:'single-source',sources:['Fixture']},200,'Local event coverage is limited. Explore the official local event calendar for more activities.'],
  [{message:'Event sources timed out.'},503,'Event listings timed out.'],
  [{message:'Connected event sources are temporarily unavailable.'},503,'event listings are unavailable.'],
  [{events:[],sources:['Fixture'],partial:true,timedOut:true},200,'Some event sources timed out. No listings could be verified in this check.'],
 ];
 for(const [json,status,message] of scenarios){
  const p=await browser.newPage({viewport:{width,height:840},timezoneId:'Europe/Paris'});
  await p.clock.setFixedTime(new Date('2026-12-25T10:00:00Z'));
  await p.addInitScript(()=>localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({manual:true,primary:{name:'Paris',country:'FR',zone:'Europe/Paris',lat:48.8566,lng:2.3522}})));
  await p.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==new URL(base).origin)return r.abort();
   if(u.pathname==='/api/events')return r.fulfill({status,json});
   if(u.pathname==='/api/city-guide')return r.fulfill({json:{cities:[],places:[]}});
   return r.continue();
  });
  try{
   await p.goto(base+'/events');
   const daily=p.getByRole('region',{name:'Selected day events'});
   await daily.getByText(message,{exact:!message.startsWith('event listings')}).first().waitFor();
   await daily.getByRole('heading',{name:'Christmas Day',exact:true}).waitFor();
   await daily.getByRole('link',{name:/City of Paris events/}).waitFor();
   assert.equal(await daily.getByRole('link',{name:/City of Paris events/}).getAttribute('href'),'https://www.paris.fr/quefaire');
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   if(status===503)assert.equal(await daily.getByText(/No verified listings/).count(),0);
   if(process.env.EVENTS_EVIDENCE_DIR)await p.screenshot({path:process.env.EVENTS_EVIDENCE_DIR+'/agenda-'+width+'-'+scenarios.findIndex(s=>s[2]===message)+'.png',fullPage:true});
  }finally{await p.close();}
 }
});
