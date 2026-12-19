const {test}=require('node:test');
const assert=require('node:assert/strict');
const browsers=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');
const calendar=page=>page.getByRole('region',{name:'Travel city monthly events calendar'});
const tz='Australia/Melbourne';
function dayInZone(zone){
 return new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
}
for(const engine of (process.env.P2_BROWSER_ENGINES||'chromium').split(',')){
 test(engine+': retry incomplete Events without hiding usable listings; Rome and Tokyo remain scoped',async t=>{
  const browser=await browsers[engine].launch();
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:820},timezoneId:tz});
  await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(_ok,err){err({code:1});}}}));
  const calls=[];
  const refreshes=[];
  let releaseRetry;
  const suspended=new Promise(resolve=>{releaseRetry=resolve;});
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url()),mode=u.searchParams.get('mode');
   if(u.origin===base&&u.pathname==='/api/events'){
    const city=u.searchParams.get('city'),zone=u.searchParams.get('zone'),country=u.searchParams.get('country'),from=u.searchParams.get('from'),to=u.searchParams.get('to');
    calls.push({city,zone,country,from,to});
    const date=dayInZone(zone),event={id:'verified-rome',title:'Verified sample market',start:date,end:date,venue:'Public Rome venue',latitude:41.901,longitude:12.491,source:'Ticket Fairy',cost:'free'};
    if(city==='Tokyo')return route.fulfill({json:{events:[{id:'missing-date',title:'Listing with missing date'}],partial:false}});
    // React StrictMode can abort the first mount request and send another
    // before any user action. Only requests carrying refresh=1 are retries.
    if(u.searchParams.get('refresh')!=='1')return route.fulfill({json:{events:[event],partial:true,sources:['Ticket Fairy']}});
    refreshes.push(calls.at(-1));
    if(refreshes.length===1){
     await suspended;
     return route.fulfill({status:503,json:{message:'Fixture unavailable'}});
    }
    return route.fulfill({json:{events:[event],partial:false,sources:['Ticket Fairy']}});
   }
   if(u.origin===base&&u.pathname==='/api/city-guide')return route.fulfill({json:mode==='nearby'?{cities:[]}:{places:[]}});
   return u.origin===base?route.continue():route.abort();
  });
  await page.goto(base+'/events');
  await page.getByText(/Couldn’t find your location/).waitFor();
  assert.equal(calls.length,0);
  async function choose(city){
   await page.getByLabel('Find event city').fill(city);
   await page.getByRole('button',{name:'Find city',exact:true}).click();
   await page.getByRole('button',{name:'Set travel city',exact:true}).click();
   await calendar(page).getByRole('heading',{name:new RegExp(city+', '+(city==='Rome'?'Italy':'Japan')+' ·')}).waitFor();
  }
  await choose('Rome');
  const list=calendar(page);
  await list.getByRole('heading',{name:'Verified sample market',exact:true}).waitFor();
  assert.equal(calls[0].zone,'Europe/Rome');
  assert.equal(calls[0].country,'IT');
  await list.getByRole('button',{name:'Details for Verified sample market'}).click();
  await list.getByText('Listing source: Ticket Fairy',{exact:true}).waitFor();
  const directions=new URL(await list.getByRole('link',{name:'Directions',exact:true}).getAttribute('href'));
  assert.equal(directions.searchParams.get('destination'),'41.901,12.491');
  await list.getByRole('button',{name:'Retry event listings',exact:true}).click();
  assert.equal(await list.getByRole('button',{name:'Checking listings…',exact:true}).isDisabled(),true);
  assert.equal(await list.getByRole('heading',{name:'Verified sample market',exact:true}).isVisible(),true);
  releaseRetry();
  await list.getByText(/Couldn’t refresh/).waitFor();
  assert.equal(await list.getByRole('heading',{name:'Verified sample market',exact:true}).isVisible(),true);
  await list.getByRole('button',{name:'Retry event listings',exact:true}).click();
  await list.getByText('1 listing this month · Select a date to explore.',{exact:false}).waitFor();
  assert.deepEqual(refreshes,[calls[0],calls[0]]);
  await choose('Tokyo');
  await list.getByText('Coverage incomplete. No listings were verified in this check.',{exact:false}).waitFor();
  await list.getByText('No verified listings for today.',{exact:true}).waitFor();
  assert.equal(await list.getByRole('heading',{name:'Verified sample market',exact:true}).count(),0);
  assert.equal(await list.getByText(/0 listings this month|^0 events$/).count(),0);
  assert.equal(calls.at(-1).zone,'Asia/Tokyo');
  assert.equal(calls.at(-1).country,'JP');
  assert.equal(await list.getByRole('button',{name:'Retry event listings',exact:true}).isVisible(),true);
 });
}

test('Rome shows the official calendar when its one successful event feed returns no listings',async t=>{
 const browser=await browsers.chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:820}});
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==base)return route.abort();
  if(url.pathname==='/api/events')return route.fulfill({json:{events:[],sources:['Ticket Fairy'],coverage:'single-source',partial:false}});
  if(url.pathname==='/api/city-guide')return route.fulfill({json:{cities:[],places:[]}});
  return route.continue();
 });
 await page.goto(base+'/events');
 const search=page.getByRole('combobox',{name:'Find event city'});
 await search.fill('Rome');
 await page.getByRole('button',{name:'Find city'}).click();
 await page.getByRole('button',{name:'Set travel city'}).first().click();
 const col=calendar(page);
 await col.getByText('No listings from the one connected source. This does not mean the city has no events.',{exact:false}).waitFor();
 assert.equal(await col.getByRole('link',{name:'Official Rome events calendar'}).getAttribute('href'),'https://turismoroma.it/it/romalive');
 assert.equal(await col.getByText(/0 listings this month|^0 events$/).count(),0);
});
