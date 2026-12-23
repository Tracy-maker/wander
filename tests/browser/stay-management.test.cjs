const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
const origin=new URL(base);
if(!['localhost','127.0.0.1'].includes(origin.hostname))throw Error('Local server required');
for(const width of [320,1280])test('accommodation remains optional and survives reload, hotel transfer and estimates at '+width,async()=>{
 const browser=await chromium.launch();
 try{
 const p=await browser.newPage({viewport:{width,height:900}});
 p.setDefaultTimeout(10000);
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin.origin)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({status:503,json:{error:'fixture offline'}});return r.continue();});
 await p.addInitScript(()=>{if(localStorage.getItem('stay-fixture'))return;
 localStorage.setItem('stay-fixture','1');
 localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'lodging-fixture',name:'Perth trip',destination:'Perth, Australia',startDate:'2030-01-01',budget:500,currency:'AUD',createdAt:'2026-12-10T00:00:00Z',accommodation:'Legacy hotel note',days:[{items:[]},{items:[]},{items:[]},{items:[]}]}]));});
 await p.goto(base+'/trip/pip/lodging-fixture');
 await p.getByRole('button',{name:'Stay & transport',exact:true}).click();
 const dialog=p.getByRole('dialog',{name:'Stay & transport'});
 const add=async(name,from,to,price)=>{
 await dialog.getByRole('button',{name:'Add accommodation',exact:true}).click();
 const form=dialog.getByRole('form',{name:'Add accommodation'});
 await form.getByLabel('Hotel name').fill(name);
 await form.getByLabel('Check-in date').fill(from);await form.getByLabel('Checkout date').fill(to);
 if(price){await form.getByText('Times, map, estimate and notes',{exact:true}).click();await form.getByLabel('Estimated amount').fill('100');await form.getByLabel('Price basis').selectOption('night');}
 await form.getByRole('button',{name:'Save accommodation'}).click();
 };
 await add('First hotel','2030-01-01','2030-01-03',true);
 await dialog.getByText('First hotel · 2030-01-01 to 2030-01-03',{exact:true}).click();
 await dialog.getByText(/2 nights/).waitFor();
 await add('Next hotel','2030-01-03','2030-01-04');
 await add('Overlapping hotel','2030-01-02','2030-01-04');
 await dialog.getByRole('button',{name:'Keep overlapping stays'}).waitFor();
 await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
 await dialog.getByRole('button',{name:'Cancel edit'}).click();
 await dialog.getByRole('button',{name:'Close',exact:true}).click();
 await p.getByRole('button',{name:'Next day',exact:true}).click();
 await p.getByRole('button',{name:'Next day',exact:true}).click();
 await p.getByText('First hotel · Checkout / Next hotel · Check-in',{exact:true}).waitFor();
 await p.reload();
 const stays=await p.evaluate(()=>JSON.parse(Object.entries(localStorage).find(([key])=>key.startsWith('wander.trip.stays.v1.'))[1]).stays);
 assert.deepEqual(stays.map(s=>s.name),['First hotel','Next hotel']);
 assert.equal(stays[0].estimate.amountMinor,10000);
 assert.match(await p.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1')),/Legacy hotel note/);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal overflow');
 }finally{await browser.close();}
});

test('confirmed hotel transfer flows through one shared whole-day route request',async()=>{
 const browser=await chromium.launch();
 try{
 const p=await browser.newPage({viewport:{width:1280,height:900}});p.setDefaultTimeout(10000);
 const calls=[],date='2030-01-02';
 await p.route('**/*',r=>{
  const req=r.request(),u=new URL(req.url());if(u.origin!==origin.origin)return r.abort();
  if(u.pathname!=='/api/route-estimate')return r.continue();
  if(req.method()==='GET')return r.fulfill({json:{version:1,regions:[],geoapifyFallback:{maxWaypoints:10}}});
  calls.push(req.postDataJSON());return r.fulfill({json:{status:'not_covered',routes:[],notice:'geoapify_daily_limit'}});
 });
 await p.addInitScript(date=>{
 const item={id:'stop',title:'Museum',time:'09:00',place:{id:'museum',name:'Museum',latitude:-31.96,longitude:115.87}};
 localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'hotel-route',destination:'Perth, Australia',currency:'AUD',budget:500,startDate:'2030-01-01',days:[{items:[]},{items:[item]},{items:[]}]}]));
 const stay=(id,checkIn,checkOut,latitude,longitude)=>({id:id.replaceAll(' ','-'),name:id,checkIn,checkOut,point:{name:id,latitude,longitude,confirmation:'user-confirmed'},estimate:null});
 localStorage.setItem('wander.trip.stays.v1.guest:hotel-route',JSON.stringify({schema:1,kind:'wanderwhiz-accommodation',tripId:'hotel-route',stays:[stay('Hotel A','2030-01-01',date,-31.95,115.86),stay('Hotel B',date,'2030-01-03',-31.97,115.88)]}));
 },date);
 await p.goto(base+'/trip/pip/hotel-route');
 await p.getByLabel('Itinerary day',{exact:true}).selectOption({label:'Day 2 of 3 · '+date});
 await p.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
 await p.getByRole('button',{name:'Walk',exact:true}).click();
 await p.getByRole('button',{name:'Show route',exact:true}).click();
 await p.getByText(/Today’s free routing allowance has been reached. Please try again tomorrow. You can still explore destinations and view previously saved routes./).waitFor();
 assert.equal(calls.length,1);
 assert.deepEqual(calls[0].origin,[-31.95,115.86]);assert.deepEqual(calls[0].waypoints,[[-31.96,115.87]]);assert.deepEqual(calls[0].destination,[-31.97,115.88]);
 assert.equal(calls[0].mode,'walk');
 }finally{await browser.close();}
});

test('hotel return loops respect whole-day supplier limits and keep independent cached leg checks available at quota',async()=>{
 const browser=await chromium.launch();
 try{
  for(const count of [8,9,10]){
   const p=await browser.newPage({viewport:{width:1280,height:900}});p.setDefaultTimeout(10000);
   const calls=[],date='2030-01-02';
   await p.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url());if(u.origin!==origin.origin)return r.abort();
    if(u.pathname!=='/api/route-estimate')return r.continue();
    if(req.method()==='GET')return r.fulfill({json:{version:1,regions:[],geoapifyFallback:{maxWaypoints:10}}});
    calls.push(req.postDataJSON());return r.fulfill({json:{status:'not_covered',routes:[],notice:'geoapify_daily_limit'}});
   });
   await p.addInitScript(({count,date})=>{
    if(localStorage.getItem('stay-boundary-fixture'))return;
    localStorage.setItem('stay-boundary-fixture','1');
    const items=Array.from({length:count},(_,i)=>({id:'visit-'+i,title:'Lisbon stop '+(i+1),time:'09:00',place:{id:'pin-'+i,name:'Lisbon stop '+(i+1),latitude:38.72+i*.001,longitude:-9.14+i*.001}}));
    localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'lisbon-hotel',destination:'Lisbon, Portugal',currency:'EUR',budget:500,startDate:'2030-01-01',days:[{items:[]},{items},{items:[]}]}]));
    localStorage.setItem('wander.trip.stays.v1.guest:lisbon-hotel',JSON.stringify({schema:1,kind:'wanderwhiz-accommodation',tripId:'lisbon-hotel',stays:[{id:'hotel',name:'Confirmed Lisbon hotel',checkIn:'2030-01-01',checkOut:'2030-01-03',point:{name:'Confirmed Lisbon hotel',latitude:38.715,longitude:-9.145,confirmation:'user-confirmed'},estimate:null}]}));
   },{count,date});
   await p.goto(base+'/trip/pip/lisbon-hotel?date='+date);
   await p.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
   await p.getByRole('button',{name:'Walk',exact:true}).click();
   await p.getByRole('button',{name:'Show route',exact:true}).click();
   if(count===10){
    await p.getByText('Whole-day checks currently support up to 11 stops.').waitFor();
    assert.equal(calls.length,0,'12 stops never exceed the protected whole-day limit');
   }else{
    await p.getByText(/Today’s free routing allowance has been reached. Please try again tomorrow. You can still explore destinations and view previously saved routes./).waitFor();
    assert.equal(calls.length,count===8?1:10,'a whole-day query is not retried; larger plans check each leg independently so cached and regional routes remain available');
    assert.deepEqual(calls[0].origin,[38.715,-9.145]);
    if(count===8){
     assert.equal(calls[0].waypoints.length,8);
     assert.deepEqual(calls[0].destination,[38.715,-9.145],'one ordered request returns to the same hotel');
    }else assert.equal(calls[0].waypoints,undefined,'11 stops use bounded individual legs instead of oversized native request');
    assert.equal(calls[0].mode,'walk');
   }
   if(count===8){
    // The exact endpoint headings are exposed in the form rather than requiring a per-leg route action.
    const endpointPanel=p.locator('details').filter({has:p.getByText('Accommodation route endpoints',{exact:true})});
    await endpointPanel.locator('summary').click();
    const end=endpointPanel.locator('label').filter({hasText:'Return to'}).locator('select');
    assert.equal(await end.count(),1);
    await end.selectOption('off');
    await p.reload();
    const afterPanel=p.locator('details').filter({has:p.getByText('Accommodation route endpoints',{exact:true})});
    await afterPanel.locator('summary').click();
    const endAfter=afterPanel.locator('label').filter({hasText:'Return to'}).locator('select');
    assert.equal(await endAfter.inputValue(),'off','the day-specific opt-out survives reload');
    const saved=await p.evaluate(()=>JSON.parse(localStorage.getItem('wander.trip.stays.v1.guest:lisbon-hotel')));
    assert.equal(saved.dayChoices['2030-01-02'].return,null);
   }
   await p.close();
  }
 }finally{await browser.close();}
});

test('a saved day endpoint whose hotel location changes needs review rather than silently reverting to automatic',async()=>{
 const browser=await chromium.launch();try{
  const p=await browser.newPage({viewport:{width:390,height:844}});p.setDefaultTimeout(10000);
  await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin.origin)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({status:503,json:{error:'fixture offline'}});return r.continue();});
  const key='wander.trip.stays.v1.guest:stay-reviewed',date='2030-01-02';
  await p.addInitScript(({key,date})=>{
   if(localStorage.getItem('stay-review-fixture'))return;localStorage.setItem('stay-review-fixture','1');
   localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'stay-reviewed',destination:'Kyoto, Japan',currency:'JPY',budget:50000,startDate:'2030-01-01',days:[{items:[]},{items:[{id:'museum',title:'Museum',time:'10:00',place:{id:'museum',name:'Museum',latitude:35.01,longitude:135.75}}]},{items:[]}]}]));
   localStorage.setItem(key,JSON.stringify({schema:2,kind:'wanderwhiz-accommodation',tripId:'stay-reviewed',stays:[{id:'hotel',name:'Kyoto Hotel',address:'Kyoto, Japan',checkIn:'2030-01-01',checkOut:'2030-01-03',point:{name:'Kyoto Hotel',latitude:35.01,longitude:135.77,confirmation:'user-confirmed'},estimate:null,paymentIds:['paid']}],dayChoices:{[date]:{return:'hotel'}}}));
   localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'JPY',expenses:[{id:'paid',name:'Hotel deposit',amount:1234,currency:'JPY',category:'Accommodation',day:'2026-10-10',itineraryId:'stay-reviewed'}]}));
  },{key,date});
  await p.goto(base+'/trip/pip/stay-reviewed?date='+date);
  await p.getByRole('button',{name:/^(?:Add )?stay & transport$/i}).click();
  const dialog=p.getByRole('dialog',{name:'Stay & transport'});
  await dialog.getByText('Kyoto Hotel · 2030-01-01 to 2030-01-03',{exact:true}).click();
  await dialog.getByRole('button',{name:'Edit stay'}).click();
  const form=dialog.getByRole('form',{name:'Edit accommodation'});
  await form.getByText('Times, map, estimate and notes',{exact:true}).click();
  await form.getByLabel('Address (optional)').fill('New Kyoto location, Japan');
  await form.getByRole('button',{name:'Save accommodation'}).click();
  await dialog.getByRole('button',{name:'Close',exact:true}).click();
  await p.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
  const panel=p.locator('details').filter({has:p.getByText('Accommodation route endpoints',{exact:true})});
  await panel.getByText(/Route totals do not include that endpoint/).waitFor();
  const select=panel.locator('label').filter({hasText:'Return to'}).locator('select');
  assert.equal(await select.inputValue(),'hotel');
  assert.equal(await select.locator('option:checked').textContent(),'Previously selected stay needs review');
  await select.selectOption('off');
  await p.reload();
  const data=await p.evaluate(key=>({stay:JSON.parse(localStorage.getItem(key)),expenses:JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')).expenses}),key);
  assert.equal(data.stay.dayChoices[date].return,null);
  assert.equal(data.stay.stays[0].point,null);
  assert.deepEqual(data.stay.stays[0].paymentIds,['paid']);
  assert.equal(data.expenses[0].amount,1234);
 }finally{await browser.close();}
});
