const test=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));

for(const width of [390,1440])test('My Journeys reminds only after the last local travel date at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},timezoneId:'America/Los_Angeles'});
 page.setDefaultTimeout(8000);
 await page.clock.setFixedTime(new Date('2027-01-19T16:00:00Z')); // Midnight Jan 20 in Perth; still Jan 19 on this device.
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==base.origin)return route.abort();
  return url.pathname.startsWith('/api/')?route.fulfill({status:503,json:{}}):route.continue();
 });
 await page.addInitScript(()=>{
  const trip=(id,name,startDate,count)=>({id,name,destination:'Perth, Australia',startDate,currency:'AUD',budget:0,source:'manual',
   days:Array.from({length:count},(_,i)=>({id:id+'-day-'+i,day:i+1,items:[]}))});
  const plans=[trip('ended','Perth weekend','2027-01-18',2),trip('active','Perth today','2027-01-20',1),trip('future','Perth next week','2027-01-27',1)];
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify(plans));
  localStorage.setItem('wander.trip.lifecycle.v1.ended',JSON.stringify({stage:'traveling',visits:[],notes:[],reviewedDates:[]}));
  for(const {id,destination} of plans)localStorage.setItem('wander.trip.map-city.v1.'+id,JSON.stringify({destination,city:{name:destination,country:'AU',lat:-31.95,lng:115.86,zone:'Australia/Perth'}}));
 });
 const records=()=>page.evaluate(()=>['wander.pip.itineraries.v1','wander.trip.lifecycle.v1.ended'].map(key=>localStorage.getItem(key)));
 await page.goto(base.origin+'/trip');
 const list=page.getByRole('region',{name:'Saved itineraries'});
 const ended=page.getByRole('region',{name:'Archived itineraries'}).getByRole('article').filter({hasText:'Perth weekend'});
 const before=await records();
 await page.getByRole('status').filter({hasText:'1 past trip has moved to your trip history'}).waitFor();
 assert.equal(await list.getByRole('article').count(),2);
 await page.getByRole('link',{name:'Make a trip',exact:true}).waitFor();
 await page.getByRole('button',{name:'View history',exact:true}).click();
 await ended.getByText('Dates passed',{exact:true}).waitFor();
 await ended.getByRole('link',{name:'Review your memories'}).waitFor();
 assert.equal(await list.getByText('Dates passed',{exact:true}).count(),0);
 assert.equal(await page.locator('details.ww-trip-archive').count(),1);
 if(process.env.TRIP_END_EVIDENCE)await page.screenshot({path:process.env.TRIP_END_EVIDENCE+'/journeys-'+width+'.png',fullPage:true});
 await ended.getByRole('link',{name:/Perth weekend/}).click();
 await page.getByRole('heading',{name:'My Memories',exact:true}).waitFor();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(process.env.TRIP_END_EVIDENCE)await page.screenshot({path:process.env.TRIP_END_EVIDENCE+'/trip-'+width+'.png',fullPage:true});
 assert.equal(await page.getByText('Your travel dates have passed.',{exact:true}).count(),0);
 assert.deepEqual(await records(),before);
});
