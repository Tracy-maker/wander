const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
const origin=new URL(base).origin;
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required');
test('trip conversions are explicit, read-only, dated and omit missing rates',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:840},isMobile:true,hasTouch:true});
 const now=new Date('2026-12-16T02:00:00Z');
 await page.clock.setFixedTime(now);
 const day='2026-12-12',ledgerKey='wanderwhiz.trip.v1';
 await page.addInitScript(({day,ledgerKey})=>{
  const plan={id:'fx-trip',name:'FX trip',destination:'Melbourne',currency:'AUD',budget:300,startDate:day,days:[{id:'d1',day:1,items:[]}]};
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([plan]));
  const receipt=(id,currency,amount,itineraryId='fx-trip')=>({id,name:id,day,currency,amount,itineraryId,category:'Food'});
  localStorage.setItem(ledgerKey,JSON.stringify({currency:'AUD',expenses:[receipt('known','JPY',1200),receipt('missing','EUR',500),receipt('own currency','AUD',200),receipt('other trip','USD',1000,'other')]}));
 },{day,ledgerKey});
 let fetches=0;
 await page.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.hostname==='open.er-api.com'){
   fetches++;
   return r.fulfill({json:{result:'success',base_code:'USD',rates:{USD:1,JPY:150,AUD:1.5},time_last_update_unix:now.getTime()/1000-72*3600,time_next_update_unix:now.getTime()/1000+3600}});
  }
  return url.origin!==origin?r.abort():url.pathname.startsWith('/api/')?r.fulfill({status:503,json:{}}):r.continue();
 });
 await page.goto(base+'/trip/pip/fx-trip?view=spending');
 const read=()=>page.evaluate(key=>localStorage.getItem(key),ledgerKey);
 const original=await read();
 const button=page.getByText('Estimate conversion to AUD',{exact:true});
 await button.waitFor();
 assert.equal(fetches,0);
 await button.click();
 const rows=page.getByRole('list',{name:'Estimated currency conversions'});
 await rows.getByText(/approximately AUD\s+12.00/).waitFor();
 await rows.getByText('Rate unavailable for EUR to AUD.').waitFor();
 await page.getByRole('alert').filter({hasText:'Rates are more than 48 hours old.'}).waitFor();
 assert.equal(await rows.getByText(/USD/).count(),0);
 assert.equal(fetches,1);
 await button.click();
 await button.click();
 await rows.waitFor();
 assert.equal(fetches,1);
 assert.equal(await read(),original);
});
