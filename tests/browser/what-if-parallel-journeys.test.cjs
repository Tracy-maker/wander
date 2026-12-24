const test=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
const date='2027-01-20';
function polyline(points){
 let text='',prior=[0,0];
 for(const point of points)point.forEach((value,i)=>{
  const next=Math.round(value*1e5),delta=next-prior[i];prior[i]=next;
  let n=delta<0?-delta*2-1:delta*2;
  while(n>=32){text+=String.fromCharCode(63+32+(n%32));n=Math.floor(n/32);}
  text+=String.fromCharCode(63+n);
 });
 return text;
}

for(const [width,city] of [[390,'Perth'],[834,'Perth'],[1440,'Perth'],[834,'Melbourne']])test('Parallel journeys preview, protected records and route opt-in at '+width+' '+city,async t=>{
 const destination=city+', Australia', latOffset=city==='Melbourne'?-5.87:0,lngOffset=city==='Melbourne'?29.1:0;
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:1050},reducedMotion:'reduce'});
 page.setDefaultTimeout(10000);
 await page.clock.setFixedTime(new Date('2027-01-19T00:00:00Z'));
 const calls=[],unexpected=[];let tiles=0;
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='tile.openstreetmap.org'||url.hostname.endsWith('.tile.openstreetmap.org')){tiles++;return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#e4ede0"/><path d="M0 180L256 40M0 20L256 220M128 0V256" stroke="white" stroke-width="12"/><text x="85" y="135" fill="#7c8f83" font-size="12">TEST TILE</text></svg>'});}
  if(url.origin!==base.origin)return route.abort();
  if(url.pathname==='/api/route-estimate'){
   const q=route.request().postDataJSON();calls.push(q);
   if(q.mode==='transit'&&Math.abs(q.origin[0]-(-31.95+latOffset))<1e-6)return route.fulfill({json:{status:'unavailable',routes:[]}});
   const points=[q.origin,...(q.waypoints||[]),q.destination];
   const legs=points.slice(1).map((end,i)=>({mode:q.mode==='car'?'CAR':q.mode==='transit'?'BUS':'WALK',distance:780,durationSeconds:600,geometrySource:q.mode==='transit'?'operator_shape':'street_network',legGeometry:{points:polyline([points[i],[points[i][0]+.001,end[1]],end])}}));
   return route.fulfill({json:{status:'ok',coverage:'network',region:city.toLowerCase(),routes:[{totalSeconds:600*legs.length,arriveAt:q.date+'T09:10:00',legs}]}}).catch(()=>{});
  }
  if(url.pathname.startsWith('/api/')){
   if(/weather|route|pip|assistant|suggest/i.test(url.pathname))unexpected.push(url.pathname);
   return route.fulfill({status:503,json:{}});
  }
  return route.continue();
 });
 await page.addInitScript(({destination,date,city,latOffset,lngOffset})=>{
  const make=(id,title,time,category,estimate,latitude,longitude)=>({id,title,time,category,estimate,place:{id:'poi-'+id,name:title,latitude:latitude+latOffset,longitude:longitude+lngOffset}});
  const plan={id:'parallel',name:'A day in '+city,destination,startDate:date,currency:'AUD',budget:30,source:'manual',days:[
   {id:'d1',day:1,items:[
    {...make('park','Kings Park','08:00–08:30','Outdoor',3000,-31.96,115.83),optionalUnpaidEstimateCurrency:'JPY'},
    make('fixed','Reserved museum','10:30–11:10','Reservation',null,-31.95,115.85),
    make('paid','Perth Aquarium','12:30–13:10','Indoor',35,-31.94,115.87),
    {...make('gallery','Optional gallery','15:00–16:00','Indoor',25,-31.93,115.85),optionalUnpaidEstimateCurrency:'AUD'},
   ]},
   {id:'d2',day:2,items:[make('other','Second day café','10:00–10:40','Cafe',null,-31.95,115.86)]}
  ]};
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([plan]));
  localStorage.setItem('wander.trip.map-city.v1.parallel',JSON.stringify({destination,city:{name:destination,country:'AU',lat:-31.95+latOffset,lng:115.86+lngOffset,zone:'Australia/'+city}}));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',expenses:[{id:'paid',name:'Perth Aquarium',amount:3500,currency:'AUD',day:'2027-01-19',category:'Other',itineraryId:'parallel'}]}));
 },{destination,date,city,latOffset,lngOffset});
 const read=()=>page.evaluate(()=>['wander.pip.itineraries.v1','wanderwhiz.trip.v1'].map(key=>localStorage.getItem(key)));
 await page.goto(base.origin+'/trip/pip/parallel?view=what-if');
 const panel=page.getByRole('region',{name:'What If?',exact:true});
 await panel.getByText(/spending is already.*over the trip budget/).waitFor();
 await panel.getByRole('button',{name:'Compare parallel journeys'}).click();
 const parallel=panel.getByRole('region',{name:'Parallel journey comparison'});
 await parallel.getByRole('heading',{name:'Parallel journeys'}).waitFor();
 const original=parallel.locator('.ww-parallel-pair section[data-proposed=false]');
 const alternate=parallel.locator('.ww-parallel-pair section[data-proposed=true]');
 const what=parallel.getByLabel('What would you change?');
 const before=await read();
 await parallel.getByLabel('Savings goal (AUD)').fill('20');
 await parallel.getByText('3 kept · 0 adjusted · 1 set aside.',{exact:true}).waitFor();
 assert.equal(await alternate.getByText('Perth Aquarium',{exact:true}).count(),1);
 assert.equal(await alternate.getByText('Reserved museum',{exact:true}).count(),1);
 assert.equal(await alternate.getByText('Optional gallery',{exact:true}).count(),0);
 // A valid imported/legacy trip may have a different explicit activity
 // estimate currency. Do not relabel JPY 3000 as AUD 3000.
 assert.match(await original.locator('dd').last().textContent(),/AUD\s*60\.00.*1 different-currency estimate/);
 assert.match(await alternate.locator('dd').last().textContent(),/AUD\s*35\.00.*1 different-currency estimate/);
 assert.equal(await parallel.locator('.ww-route-line-walk').count(),0);
 const marker=(column)=>column.locator('.ww-itinerary-pin').first();
 const map=(column)=>column.locator('.leaflet-container');
 const position=async column=>{const a=await marker(column).boundingBox(),b=await map(column).boundingBox();return [a.x-b.x,a.y-b.y];};
 if(width===390){
  assert.equal(await original.isVisible(),false);
  await marker(alternate).waitFor();
  const p=await position(alternate);
  await parallel.getByRole('button',{name:'Original Journey',exact:true}).click();
  await marker(original).waitFor();
  assert.equal(await original.isVisible(),true);
  assert.equal(await alternate.isVisible(),false);
  assert.ok((await position(original)).every((x,i)=>Math.abs(x-p[i])<=3));
  await parallel.getByRole('button',{name:'Alternative Journey',exact:true}).click();
 }else{
  await marker(original).waitFor();await marker(alternate).waitFor();
  assert.ok((await original.boundingBox()).x<(await alternate.boundingBox()).x);
  const a=await map(original).boundingBox(),b=await map(alternate).boundingBox();
  assert.ok(Math.abs(a.width-b.width)<=1&&Math.abs(a.height-b.height)<=1);
  const p=await position(original);
  assert.ok((await position(alternate)).every((x,i)=>Math.abs(x-p[i])<=3));
  await original.locator('.leaflet-control-zoom-in').click();
  await page.waitForTimeout(500);
  const zoom=await position(original);
  assert.ok((await position(alternate)).every((x,i)=>Math.abs(x-zoom[i])<=3));
 }
 assert.ok(tiles>0,'actual Leaflet tile requests occur');
 await alternate.locator('.leaflet-tile-loaded').first().waitFor();
 await alternate.locator('.leaflet-tile-loaded').first().evaluate(img=>{if(!img.complete||img.naturalWidth<=0||Number(getComputedStyle(img).opacity)<.99)throw Error('Basemap tile not visibly loaded');});
 await what.selectOption('weather');
 await parallel.getByLabel('Simulate weather').selectOption('flood');
 await parallel.getByText(/Pause affected travel/).waitFor();
 assert.equal(await parallel.getByRole('button',{name:/Check walk(?:ing)? routes/}).count(),0);
 await parallel.getByLabel('Simulate weather').selectOption('rain');
 assert.equal(await alternate.getByText('Perth Aquarium',{exact:true}).count(),1);
 await what.selectOption('closure');
 await parallel.getByLabel('If this stop is closed').selectOption('gallery');
 await parallel.getByText(/Hypothetical scenario/).waitFor();
 assert.equal(await alternate.getByText('Optional gallery',{exact:true}).count(),0);
 assert.equal(await parallel.getByLabel('If this stop is closed').locator('option[value="fixed"]').count(),0);
 assert.equal(await parallel.getByLabel('If this stop is closed').locator('option[value="paid"]').count(),0);
 assert.equal(calls.length,0);
 await what.selectOption('time');
 await parallel.getByLabel('Finish the last stop by').fill('14:30');
 await parallel.getByText(/Finish the last stop at/).waitFor();
 await parallel.getByLabel('Walking limit (min, optional)').fill('15');
 assert.equal(calls.length,0,'opening, switches, sliders and typing are all local');
 assert.deepEqual(unexpected,[]);
 assert.deepEqual(await read(),before);
 await parallel.getByRole('button',{name:/Check walk(?:ing)? routes/}).click();
 await alternate.getByText('Over your 15-min walking limit.').waitFor();
 assert.ok(calls.length>0&&calls.length<=12&&calls.every(q=>q.mode==='walk'&&q.date===date));
 assert.ok((await parallel.locator('.ww-route-line-walk').count())>=2);
 const checks=calls.length;
 await parallel.getByLabel('Walking limit (min, optional)').fill('25');
 await alternate.getByText('Within your 25-min walking limit.').waitFor();
 assert.equal(calls.length,checks,'changing tolerance only compares checked metrics');
 assert.deepEqual(await read(),before);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(process.env.PARALLEL_EVIDENCE){
  await page.evaluate(()=>(document.activeElement?.blur(),window.scrollTo(0,0)));
  await page.screenshot({path:process.env.PARALLEL_EVIDENCE+'/parallel-'+width+(city==='Perth'?'':'-'+city.toLowerCase())+'.png',fullPage:true,animations:'disabled'});
 }
 await parallel.getByRole('button',{name:'Back to scenarios'}).click();
 assert.equal(await panel.getByRole('region',{name:'Choose a scenario'}).getByRole('button').count(),6);
 await panel.getByRole('button',{name:'Compare parallel journeys'}).click();
 await parallel.getByLabel('Savings goal (AUD)').fill('20');
 await parallel.getByRole('button',{name:'Open full scenario to use a plan'}).click();
 await panel.getByRole('button',{name:'Preview savings',exact:true}).waitFor();
 assert.equal(calls.length,checks,'opening full scenario does not silently start a paid-route check');
 await panel.getByRole('button',{name:'Back to scenarios'}).click();
 await panel.getByRole('button',{name:'Compare parallel journeys'}).click();
 await parallel.getByLabel('Day to compare').selectOption('1');
 await original.getByText('Second day café').waitFor({state:width===390?'attached':'visible'});
 assert.deepEqual(await read(),before);
 const beforeWalk=calls.length;
 await parallel.getByRole('button',{name:'Explore a shorter walk'}).click();
 await panel.getByRole('button',{name:'Compare this day'}).waitFor();
 assert.equal(calls.length,beforeWalk,'hand-off does not silently start checking routes');
 await panel.getByRole('button',{name:'Back to scenarios'}).click();
 await panel.getByRole('button',{name:'Compare parallel journeys'}).click();
 await parallel.getByLabel('Day to compare').selectOption('0');
 await parallel.getByLabel('Savings goal (AUD)').fill('20');
 await parallel.getByRole('button',{name:'Drive',exact:true}).click();
 assert.equal(calls.length,beforeWalk);
 await parallel.getByRole('button',{name:'Check driving routes'}).click();
 await alternate.getByText('Driving route checked').waitFor();
 assert.ok(await alternate.locator('.ww-route-line-drive').count()>0);
 assert.ok(calls.slice(beforeWalk).every(q=>q.mode==='car'));
 assert.equal(calls.slice(beforeWalk).length,1,'one ordered multi-stop car request serves shared original and alternative segments');
 assert.ok(calls[beforeWalk].waypoints.length>=1);
 const beforeTransit=calls.length;
 await parallel.getByRole('button',{name:'Transit',exact:true}).click();
 assert.equal(calls.length,beforeTransit);
 await parallel.getByRole('button',{name:'Check public transport routes'}).click();
 await alternate.getByText(/Some connections checked/).waitFor();
 assert.ok(await alternate.locator('.ww-route-line-transit').count()>0);
 assert.ok(await alternate.locator('.ww-itinerary-pin').count()>=3);
 assert.ok(calls.slice(beforeTransit).every(q=>q.mode==='transit'));
 assert.deepEqual(await read(),before);
});
