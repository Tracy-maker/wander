const assert=require('node:assert/strict');
const {test}=require('node:test');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
const {event,date,clock,venue,url:reviewedUrl}=require('./reviewed-nyc-case.cjs');
const city={name:'New York, United States',country:'US',lat:40.7128,lng:-74.006,zone:'America/New_York',holidaySubdivision:'US-NY'};
const draft={id:'registry-nyc-qa',destination:city.name,currency:'USD',source:'manual',budget:0,name:'NYC synthetic acceptance',startDate:date,
 days:[{id:'ny-day-1',items:[]},{id:'ny-day-2',items:[]}]};

test('a real reviewed NYC Parks listing retains date, map pin and official URL in My Plan', {skip:process.env.TEST_NYC_SNAPSHOT_CLOCK!=='true'},async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
 try{
  const page=await browser.newPage({viewport:{width:390,height:850},timezoneId:city.zone});
  page.setDefaultTimeout(12000);
  await page.clock.setFixedTime(new Date(clock));
  await page.addInitScript(({city,draft})=>{
   if(!localStorage.getItem('wander.pip.itineraries.v1'))localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([draft]));
   localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({primary:city,manual:true}));
  },{city,draft});
  await page.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==base.origin)return r.abort();
   if(u.pathname==='/api/city-guide')return r.fulfill({json:{places:[],cities:[]}});
   return r.continue();
  });
  await page.goto(base.origin+'/events');
  const card=page.getByRole('article').filter({has:page.getByRole('heading',{name:event,exact:true})});
  await card.getByRole('button',{name:'Details for '+event}).click();
  await card.getByText('Listing source: NYC Parks (open-data snapshot)').waitFor();
  await card.getByText(venue,{exact:false}).first().waitFor();
  const href=await card.getByRole('link',{name:'View event details'}).getAttribute('href');
  assert.equal(new URL(href).hostname,'www.nycgovparks.org');
  assert.equal(href,reviewedUrl);
  await card.getByRole('button',{name:'Save '+event,exact:true}).click();
  await page.goto(base.origin+'/trip/pip/'+draft.id+'?date='+date+'&view=plan&page=places');
  const favorites=page.getByRole('region',{name:'Saved places for this city',exact:true});
  await favorites.getByRole('button',{name:'Add '+event+' to this day'}).click();
  await page.getByText(event+' added to this day.',{exact:true}).waitFor();
  const [plan]=await page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1')));
  const [item]=plan.days[0].items;
  assert.equal(item.title,event);
  assert.ok(item.eventListing);
  assert.ok(Number.isFinite(item.place?.latitude)&&Number.isFinite(item.place?.longitude));
  assert.equal(item.eventListing.start,date);
  assert.equal(item.eventListing.url,href);
  assert.equal(item.eventListing.source,'NYC Parks (open-data snapshot)');
  await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Day',exact:true}).click();
  assert.equal(await page.getByRole('link',{name:'NYC Parks (open-data snapshot)',exact:true}).getAttribute('href'),href);
  assert.equal(plan.days[1].items.length,0);
 }finally{await browser.close();}
});
