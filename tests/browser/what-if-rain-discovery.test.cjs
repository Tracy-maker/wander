const test=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
const tripDate='2027-04-06';
const city={name:'Perth, Australia',country:'AU',lat:-31.95,lng:115.86,zone:'Australia/Perth'};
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
test('rain reuses the nearby culture feed on mobile, checks hours and applies only after confirmation',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});
 await page.clock.setFixedTime(new Date('2027-04-04T04:00:00Z'));
 const requests=[];
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==base.origin)return route.abort();
  if(url.pathname==='/api/discover'&&url.searchParams.get('category')==='culture'){
   requests.push(url.toString());
   return route.fulfill({json:{places:[{id:'way/456',name:'Riverside Art Museum',latitude:-31.950588,longitude:115.860943,admission:'free',
    rainVisit:{entity:'way/456',hours:'Mo-Su 10:00-17:00; PH off',hoursChecked:'2027-04-03',feeChecked:'2027-04-04',latitude:-31.950588,longitude:115.860943}}]}});
  }
  if(url.pathname==='/api/route-estimate'){
   const q=route.request().postDataJSON();
   return route.fulfill({json:{status:'ok',coverage:'network',region:'perth',routes:[{totalSeconds:240,arriveAt:q.date+'T09:04:00',
    legs:[{mode:'WALK',distance:320,geometrySource:'street_network',legGeometry:{points:line([q.origin,q.destination])}}]}]}});
  }
  return url.pathname.startsWith('/api/')?route.fulfill({status:503,json:{}}):route.continue();
 });
 await page.addInitScript(({city,tripDate})=>{
  const make=(id,title,time,category,latitude)=>({id,title,time,category,estimate:null,place:{id:'poi-'+id,name:title,latitude,longitude:115.862}});
  const saved={id:'rain-dynamic',name:'Perth QA',destination:city.name,startDate:tripDate,currency:'AUD',budget:120,source:'manual',days:[{id:'d1',day:1,items:[
   make('fixed','Fixed booking','10:00–10:30','Reservation',-31.950),
   make('park','Kings Park','11:00–12:00','Outdoor',-31.951),
   make('lunch','Indoor lunch','13:00–13:30','Indoor',-31.952),
  ]}]};
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([saved]));
  localStorage.setItem('wander.trip.map-city.v1.rain-dynamic',JSON.stringify({destination:city.name,city}));
 },{city,tripDate});
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1')));
 await page.goto(base.origin+'/trip/pip/rain-dynamic?view=what-if');
 const panel=page.getByRole('region',{name:'What If?',exact:true});
 const before=await read();
 await panel.getByRole('button',{name:'Bad weather',exact:true}).click();
 const review=panel.getByRole('region',{name:'Scenario comparison',exact:true});
 await review.getByText(/Swap Kings Park for Riverside Art Museum/).first().waitFor();
 assert.equal(requests.length,1);
 assert.deepEqual(await read(),before);
 await review.getByRole('button',{name:'Use this plan',exact:true}).click();
 await panel.getByRole('button',{name:'Undo last change'}).waitFor();
 const after=await read();
 assert.equal(after[0].days[0].items[1].title,'Riverside Art Museum');
 assert.deepEqual(after[0].days[0].items[0],before[0].days[0].items[0]);
 assert.equal(after[0].budget,before[0].budget);
 await panel.getByRole('button',{name:'Undo last change'}).click();
 await panel.getByText('Original plan restored.').waitFor();
 assert.deepEqual((await read())[0].days,before[0].days);
});
