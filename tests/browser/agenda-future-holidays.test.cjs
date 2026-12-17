const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
if(!['localhost','127.0.0.1'].includes(base.hostname))throw Error('Local server required');
const origin=base.origin;
const cases=[
 {city:{name:'Port Vila, Vanuatu',country:'VU',zone:'Pacific/Efate',lat:-17.74,lng:168.32},day:'2026-12-25',name:'Christmas Day',host:'pmo.gov.vu'},
 {city:{name:'Port Vila, Vanuatu',country:'VU',zone:'Pacific/Efate',lat:-17.74,lng:168.32},day:'2026-12-26',name:'Family Day',host:'pmo.gov.vu'},
 {city:{name:'Nadi, Fiji',country:'FJ',zone:'Pacific/Fiji',lat:-17.80,lng:177.42},day:'2027-10-11',name:'Fiji Day (observed)',host:'www.fiji.gov.fj'},
 {city:{name:'London, United Kingdom',country:'GB',zone:'Europe/London',lat:51.508,lng:-0.128},day:'2028-01-03',name:'New Year’s Day',host:'www.gov.uk'},
 {city:{name:'Graz, Austria',country:'AT',zone:'Europe/Vienna',lat:47.07,lng:15.44},day:'2030-04-22',name:'Easter Monday',host:'www.edm.gv.at'},
 {city:{name:'Graz, Austria',country:'AT',zone:'Europe/Vienna',lat:47.07,lng:15.44},day:'2035-04-22'},
 {city:{name:'Asunción, Paraguay',country:'PY',zone:'America/Asuncion',lat:-25.286,lng:-57.647},day:'2026-05-15',estimate:true},
];
for(const width of [390,1280])test('Agenda keeps official year coverage independent of Events failure at '+width,async()=>{
 const b=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
 try{
 for(const {city,day,name,host,estimate} of cases){
  const p=await b.newPage({viewport:{width,height:850},timezoneId:city.zone});
  p.setDefaultTimeout(7000);
  await p.clock.setFixedTime(new Date(day+'T10:00:00Z'));
  await p.addInitScript(value=>localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({primary:value,manual:true})),city);
  await p.route('**/*',r=>{const u=new URL(r.request().url());
   if(u.origin!==origin)return r.abort();
   if(u.pathname==='/api/city-guide')return r.fulfill({json:{places:[],cities:[]}});
   if(u.pathname==='/api/events')return r.fulfill({status:503,json:{error:'Offline verification, upstream event API not called'}});
   return r.continue();
  });
  await p.goto(origin+'/events');
  const x=p.getByRole('button',{name:new RegExp('^'+day+' ·')});
  await x.waitFor();
  if(estimate){
   await p.getByText('Rule-based holiday estimates. Check official local dates before travel.',{exact:true}).waitFor();
   assert.match(await x.getAttribute('aria-label'),/rule/i);
   await x.click();
   const rule=p.getByRole('link',{name:/^Rule source for /});
   await rule.waitFor();
   assert.match(await rule.getAttribute('href'),/vacanza\/holidays/);
   assert.equal(await p.getByRole('link',{name:/^Official source for /}).count(),0);
  }else if(name){
   assert.match(await x.getAttribute('aria-label'),/holiday/i);
   await x.click();
   const link=p.getByRole('link',{name:'Official source for '+name});
   await link.waitFor();
   assert.equal(new URL(await link.getAttribute('href')).hostname,host);
  } else {
   assert.doesNotMatch(await x.getAttribute('aria-label'),/holiday/i);
   await p.getByText('Holiday dates are not verified for this location and year.',{exact:true}).waitFor();
  }
  await p.close();
 }
 } finally {await b.close();}
});

for(const width of [390,1280])test('Agenda city search applies the region without a second holiday request at '+width,async()=>{
 const b=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
 try{
  const p=await b.newPage({viewport:{width,height:850},timezoneId:'Europe/Berlin'});
  const day='2030-11-01', seen=[];
  await p.clock.setFixedTime(new Date(day+'T10:00:00Z'));
  await p.route('**/*',r=>{const u=new URL(r.request().url());
   if(u.hostname==='geocoding-api.open-meteo.com')return r.fulfill({json:{results:[{name:'Augsburg',admin1:'Bayern',country:'Germany',country_code:'DE',timezone:'Europe/Berlin',latitude:48.371,longitude:10.898}]}});
   if(u.origin!==origin)return r.abort();
   if(u.pathname==='/api/city-guide')return r.fulfill({json:{places:[],cities:[]}});
   if(u.pathname==='/api/events'){seen.push(u.searchParams.get('holidaySubdivision'));return r.fulfill({status:503,json:{error:'Fixture tests holiday data independently of Events'}});}
   return r.continue();
  });
  await p.goto(origin+'/events');
  const field=p.getByRole('combobox',{name:'Find event city'});
  await field.fill('Augsburg');
  await p.getByRole('option',{name:/Augsburg, Bayern, Germany/}).click();
  const row=p.getByRole('button',{name:new RegExp('^'+day+' ·.*rule','i')});
  await row.click();
  await p.getByRole('link',{name:/^Rule source for /}).waitFor();
  assert.equal(await p.getByRole('link',{name:/^Official source for /}).count(),0);
  assert.deepEqual(seen,['DE-BY']);
 } finally {await b.close();}
});
