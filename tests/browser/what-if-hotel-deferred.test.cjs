const test=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
const city={name:'Perth, Australia',country:'AU',lat:-31.95,lng:115.86,zone:'Australia/Perth'};
const today='2027-04-06',tomorrow='2027-04-07';
const tripKey='wander.pip.itineraries.v1',stayKey='wander.trip.stays.v1.guest:hotel-reschedule';
function line(points){
 let out='',previous=[0,0];
 for(const p of points)p.forEach((v,i)=>{
  const next=Math.round(v*1e5),delta=next-previous[i];previous[i]=next;
  let n=delta<0?-delta*2-1:delta*2;
  while(n>=32){out+=String.fromCharCode(63+32+(n%32));n=Math.floor(n/32);}
  out+=String.fromCharCode(63+n);
 });
 return out;
}
test('confirmed lodging no longer hides date checks, reviews both hotels and preserves all records on Apply and Undo',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});page.setDefaultTimeout(10000);
 await page.clock.setFixedTime(new Date('2027-04-06T00:00:00Z'));
 const calls=[];
 let gate;
 function holdNext(){
  let entered,release;
  const pending=new Promise(resolve=>{entered=resolve;});
  const wait=new Promise(resolve=>{release=resolve;});
  gate={entered,wait};
  return {pending,release:()=>{gate=undefined;release();}};
 }
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());if(url.origin!==base.origin)return route.abort();
  if(url.pathname==='/api/discover'&&url.searchParams.get('category')==='culture'){
   return route.fulfill({json:{places:[{id:'way/456',name:'Art Museum',latitude:-31.955,longitude:115.86,admission:'free',
    deferredVisit:{entity:'way/456',hours:'24/7',hoursChecked:'2027-04-03',feeChecked:'2027-04-04',latitude:-31.955,longitude:115.86}}]}});
  }
  if(url.pathname==='/api/route-estimate'&&route.request().method()==='POST'){
   const q=route.request().postDataJSON();calls.push(q);
   const held=gate;if(held){held.entered();await held.wait;}
   return route.fulfill({json:{status:'ok',coverage:'network',region:'perth',routes:[{totalSeconds:600,arriveAt:q.date+'T09:10:00',legs:[{mode:'WALK',distance:780,geometrySource:'street_network',legGeometry:{points:line([q.origin,q.destination])}}]}]}}).catch(error=>{if(!held)throw error;});
  }
  return url.pathname.startsWith('/api/')?route.fulfill({status:503,json:{}}):route.continue();
 });
 await page.addInitScript(({city,today,tomorrow,tripKey,stayKey})=>{
  const activity=(id,title,time,category,latitude,poi='poi-'+id)=>({id,title,time,category,estimate:null,place:{id:poi,name:title,latitude,longitude:115.86}});
  const visit=activity('museum','Art Museum','13:00–13:45','Museum',-31.955,'way/456');
  const saved={id:'hotel-reschedule',name:'Perth stay QA',destination:city.name,startDate:today,currency:'AUD',budget:120,transport:'Walk',source:'manual',accommodation:'Legacy hotel note',days:[
   {id:'d1',day:1,items:[activity('library','Library','15:00–16:00','Indoor',-31.951)]},
   {id:'d2',day:2,items:[activity('park','Park','10:00–11:00','Outdoor',-31.954),activity('fixed','Fixed booking','16:00–17:00','Reservation',-31.953)]},
   {id:'d3',day:3,items:[]}],whatIfDeferred:[{stop:visit,originalDate:today,kind:'skip'}]};
  localStorage.setItem(tripKey,JSON.stringify([saved]));
  localStorage.setItem('wander.trip.map-city.v1.hotel-reschedule',JSON.stringify({destination:city.name,city}));
  const stay=(id,name,checkIn,checkOut,latitude)=>({id,name,checkIn,checkOut,point:{name,latitude,longitude:115.86,confirmation:'user-confirmed'},estimate:null});
  localStorage.setItem(stayKey,JSON.stringify({schema:1,kind:'wanderwhiz-accommodation',tripId:'hotel-reschedule',stays:[
   {...stay('old','Old hotel','2027-04-04',tomorrow,-31.97),checkOutTime:'10:00'},
   {...stay('new','New hotel',tomorrow,'2027-04-09',-31.92),checkInTime:'14:00'}]}));
 },{city,today,tomorrow,tripKey,stayKey});
 const read=()=>page.evaluate(({tripKey,stayKey})=>({trips:JSON.parse(localStorage.getItem(tripKey)),stays:localStorage.getItem(stayKey),ledger:localStorage.getItem('wanderwhiz.trip.v1')}),{tripKey,stayKey});
 await page.goto(base.origin+'/trip/pip/hotel-reschedule?view=what-if');
 const panel=page.getByRole('region',{name:'What If?',exact:true});
 const before=await read();
 const next=panel.getByRole('button',{name:'Check tomorrow',exact:true});
 await next.waitFor();
 await panel.getByText('Choose a date',{exact:true}).click();
 await panel.getByLabel('New visit date').selectOption('2027-04-08');
 assert.equal(await panel.getByRole('button',{name:'Check selected date'}).isEnabled(),true);
 await panel.getByText('Choose a date',{exact:true}).click();
 const nav=page.getByRole('navigation',{name:'Trip workspace'});
 const hidden=holdNext();
 await next.click();await hidden.pending;
 await page.getByRole('link',{name:'Overview',exact:true}).click();
 hidden.release();
 await nav.getByRole('link',{name:'What If',exact:true}).click();
 const review=panel.getByRole('region',{name:'Review a new visit time',exact:true});
 await next.waitFor();
 assert.equal(await next.isEnabled(),true,'a hidden request must release the pending check');
 assert.equal(await review.count(),0,'a canceled request never creates a review');
 assert.equal(await panel.getByText(/The check timed out/).count(),0);
 const movedHotel=holdNext();
 await next.click();await movedHotel.pending;
 await page.evaluate(key=>{
  const data=JSON.parse(localStorage.getItem(key));
  data.stays.find(stay=>stay.id==='new').point.latitude=-31.925;
  localStorage.setItem(key,JSON.stringify(data));
  window.dispatchEvent(new Event('wander-trip-stays-changed'));
 },stayKey);
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(button=>button.textContent.trim()==='Check tomorrow'&&!button.disabled));
 movedHotel.release();
 assert.equal(await review.count(),0,'changing the target hotel cancels outstanding evidence');
 await page.evaluate(({key,original})=>{
  localStorage.setItem(key,original);window.dispatchEvent(new Event('wander-trip-stays-changed'));
 },{key:stayKey,original:before.stays});
 await next.click();
 await review.getByText(/Leave Old hotel by 09:50/).waitFor();
 await review.getByText(/Return to New hotel around 17:10/).waitFor();
 await page.getByRole('link',{name:'Overview',exact:true}).click();
 await nav.getByRole('link',{name:'What If',exact:true}).click();
 await review.getByText(/Return to New hotel around 17:10/).waitFor();
 assert.ok(calls.some(q=>q.origin[0]===-31.97&&q.date===tomorrow));
 assert.ok(calls.some(q=>q.destination[0]===-31.92&&q.date===tomorrow));
 assert.deepEqual(await read(),before);
 await review.getByRole('button',{name:'Keep for later'}).click();
 assert.deepEqual(await read(),before);
 await next.click();
 await review.getByRole('button',{name:'Use this time'}).click();
 const undo=panel.getByRole('button',{name:'Undo rescheduled visit'});await undo.waitFor();
 const after=await read();
 assert.deepEqual(after.trips[0].days[0],before.trips[0].days[0]);
 assert.deepEqual(after.trips[0].days[1].items.map(x=>x.id),['park','museum','fixed']);
 assert.deepEqual(after.trips[0].days[1].items.filter(x=>x.id!=='museum'),before.trips[0].days[1].items);
 assert.equal(after.trips[0].whatIfDeferred?.length??0,0);
 assert.equal(after.stays,before.stays);assert.equal(after.ledger,before.ledger);
 await undo.click();
 await panel.getByText('Visit returned to places for later.',{exact:true}).waitFor();
 const restored=await read();assert.deepEqual(restored.trips[0].days,before.trips[0].days);assert.deepEqual(restored.trips[0].whatIfDeferred,before.trips[0].whatIfDeferred);
 assert.equal(restored.stays,before.stays);assert.equal(restored.ledger,before.ledger);
 for(const width of [320,1280]){
  await page.setViewportSize({width,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }
});
