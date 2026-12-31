const {openPlanPage}=require('./my-plan-navigation.cjs');
const {test}=require('node:test'), assert=require('node:assert/strict'),{chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787',origin=new URL(base).origin;
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test only');
const key='wander.pip.itineraries.v1', start='2031-05-10';
const cities=[
 {name:'Ballina',admin1:'Connacht',country:'Ireland',country_code:'IE',timezone:'Europe/Dublin',latitude:54.114,longitude:-9.151,id:2966778},
 {name:'Augsburg',admin1:'Bavaria',country:'Germany',country_code:'DE',timezone:'Europe/Berlin',latitude:48.371,longitude:10.898,id:2954172}
];
async function setup(t,city,fail=false){
 const b=await chromium.launch();t.after(()=>b.close());
 const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true});p.setDefaultTimeout(15000);
 const calls=[];
 await p.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='geocoding-api.open-meteo.com')return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{results:[city]}});
  if(u.origin!==origin)return r.abort();
  if(u.pathname==='/api/travel-agent'){calls.push('AI');return r.fulfill({status:503,json:{error:'unavailable'}});}
  if(u.pathname==='/api/events')return r.fulfill({json:{events:[],holidays:[]}});
  if(u.pathname==='/api/discover'){
   calls.push(u.searchParams.get('type'));
   if(fail)return r.fulfill({status:503,json:{error:'unavailable'}});
   const food=u.searchParams.get('type')==='restaurants';
   assert.ok(Math.abs(Number(u.searchParams.get('lat'))-city.latitude)<.001);
   return r.fulfill({json:{places:Array.from({length:12},(_,i)=>({id:(food?'food':'sight')+i,name:city.name+' '+(food?'Cafe':'Museum')+' '+i,latitude:city.latitude+i/10000,longitude:city.longitude,kind:food?'cafe':'museum',source:'Local synthetic listing',admission:food?'unknown':'free',hours:'24/7'}))}});
  }
  return r.continue();
 });
 await p.goto(base+'/trip#trip-starter');const f=p.getByRole('form',{name:'Create a starter itinerary'});
 await f.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');await f.getByLabel('Destination',{exact:true}).fill(city.name);
 await p.getByRole('option',{name:city.name+', '+city.admin1+', '+city.country,exact:true}).click();
 await f.getByLabel('Start date',{exact:true}).fill(start);await f.getByLabel('Days',{exact:true}).fill('2');
 return {p,f,calls};
}
for(const [i,budget] of ['later','amount','free','zero'].entries())test('P0 remote city and '+budget+' generate named daily stops, preserve identity and reopen',async t=>{
 const city=cities[i%2],{p,f,calls}=await setup(t,city);
 if(budget!=='later'){
  await f.getByText('Optional trip details',{exact:true}).click();
  await f.getByLabel('Budget choice').selectOption(budget==='free'?'free':'amount');
  if(budget!=='free'){
   await f.getByLabel('Budget currency').selectOption('AUD');
   await f.getByLabel('Planned amount',{exact:true}).fill(budget==='zero'?'0':'400');
  }
 }
 await f.getByRole('button',{name:'Draft with Pip',exact:true}).click();
 const dialog=p.getByRole('dialog',{name:'Plan the open time'});await dialog.getByRole('heading',{name:'Review your draft'}).waitFor();
 assert.equal(await dialog.getByRole('region',{name:/Draft for Day/}).count(),2);
 assert.equal(await dialog.getByText(/No named place is selected/).count(),0);
 assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]'),key),[]);
 await dialog.getByRole('button',{name:/Add \d+ selected to draft/}).click();
 if(budget==='amount'){
  const callsBefore=calls.length;
  await p.reload();
  await p.getByText('Stops added to the draft. Nothing is saved until you choose Save to My Trip.').waitFor();
  assert.equal(await dialog.isVisible(),false,'restoring review must not replay automatic lookups');
  assert.equal(calls.length,callsBefore);
  assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]'),key),[]);
 }
 await p.getByRole('button',{name:'Save to My Trip',exact:true}).click();await p.waitForURL('**/trip/pip/*');
 const [plan]=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 assert.equal(plan.destinationCity.providerId,'geonames:'+city.id);assert.equal(plan.destinationCity.zone,city.timezone);
 assert.equal(plan.destinationCity.region,city.admin1);assert.equal(plan.destinationCity.lat,city.latitude);
 assert.equal(plan.days.length,2);assert.ok(plan.days.every(d=>d.items.some(s=>s.place)));
 const stops=plan.days.flatMap(d=>d.items);assert.equal(new Set(stops.map(s=>s.title)).size,stops.length);assert.ok(stops.every(s=>s.estimate===null));
 assert.equal(plan.budget,budget==='amount'?400:0);assert.equal(plan.currency,budget==='amount'||budget==='zero'?'AUD':'EUR');
 assert.equal(plan.budgetIntent,budget==='amount'?undefined:budget);assert.equal(calls.includes('AI'),false,'local planner remains functional with AI unavailable');
 const url=p.url();await p.getByRole('heading',{name:'Day 1 · '+start,exact:true}).waitFor();
 await p.getByRole('button',{name:/^Show on map:/}).first().waitFor();
 await p.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'What If',exact:true}).click();
 await p.getByRole('button',{name:'Spend less',exact:true}).waitFor();
 await p.goto(url);await openPlanPage(p,'Settings');
 await p.getByRole('link',{name:'View trip budget',exact:true}).click();
 const region=p.getByRole('region',{name:'My Spending',exact:true});await region.getByText(/^(Edit|Set) planned budget$/).first().click();await region.getByRole('form',{name:'Edit planned budget'}).waitFor();
 const input=region.getByLabel('Planned budget ('+plan.currency+')');await input.fill('');await region.getByRole('button',{name:'Save planned budget'}).click();
 await region.getByText(/Planned budget cleared|Free activities only saved/).waitFor();
 await p.goto(url);await p.reload();await p.getByRole('heading',{name:'Day 1 · '+start,exact:true}).waitFor();
 const [next]=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);assert.deepEqual(next.days,plan.days);assert.deepEqual(next.destinationCity,plan.destinationCity);assert.equal(next.budget,0);
});
test('no listings: automatic cannot save an empty plan; distinct manual creation still works',async t=>{
 const {p,f}=await setup(t,cities[0],true);
 await f.getByRole('button',{name:'Draft with Pip',exact:true}).click();
 const dialog=p.getByRole('dialog',{name:'Plan the open time'});await dialog.getByRole('alert').waitFor();
 await dialog.getByRole('button',{name:'Close Pip draft'}).click();
 assert.equal(await p.getByRole('button',{name:'Save to My Trip',exact:true}).isEnabled(),false);
 assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]'),key),[]);
 await f.getByRole('button',{name:'Review trip',exact:true}).click();
 await p.getByRole('button',{name:'Save to My Trip',exact:true}).click();await p.waitForURL('**/trip/pip/*');
 const [plan]=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 assert.equal(plan.budgetIntent,'later');assert.equal(plan.days.length,2);assert.ok(plan.days.every(d=>!d.items.length));
});
