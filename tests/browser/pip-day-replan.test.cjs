const {enterEditMode:enterTripEdit}=require('./my-plan-navigation.cjs');
const {openReview}=require('./my-plan-navigation.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');
for(const width of [390,1280])test('Pip replans only the chosen day after consent at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:850}});
 const sent=[];let unavailable=false;
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==new URL(base).origin)return route.abort();
  if(url.pathname==='/api/travel-agent'){
   sent.push(route.request().postDataJSON());
   return route.fulfill(unavailable?{status:503,json:{error:'Fixture temporary outage'}}:{json:{replanOrder:[1,0]}});
  }
  return route.continue();
 });
 await page.addInitScript(explicitFree=>{
  const key='wander.pip.itineraries.v1';
  if(localStorage.getItem(key))return;
  const stop=(id,title,latitude,time='')=>({id,title,time,category:'Sightseeing',estimate:null,place:{id,name:title,latitude,longitude:135.50}});
  const fixture={id:'replan-osaka',name:'Private reference not shared',destination:'Osaka',startDate:'2026-12-19',
   budget:0,...(explicitFree?{budgetIntent:'free'}:{}),currency:'JPY',source:'manual',accommodation:'PRIVATE HOTEL DETAIL',transport:'Private info',
   days:[{id:'one',day:1,items:[stop('museum','Science Museum',34.67),stop('time','Dinner booking',34.68,'18:00'),stop('garden','City Garden',34.70)]},
    {id:'two',day:2,items:[stop('aquarium','Aquarium',34.66)]}]};
  localStorage.setItem(key,JSON.stringify([fixture]));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'JPY',saved:[
   {id:'library',name:'Osaka Library',kind:'attraction',latitude:34.69,longitude:135.50,address:'Osaka',admission:explicitFree?'free':'unknown'},
   {id:'paid-tower',name:'Osaka Paid Tower',kind:'attraction',latitude:34.69,longitude:135.51,address:'Osaka',admission:'paid'}
  ]}));
 },width===1280);
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0]);
 await page.goto(base+'/trip/pip/replan-osaka');
 const original=await read();
 await enterTripEdit(page);await page.getByLabel('Options for Science Museum',{exact:true}).click();
 await page.getByRole('button',{name:'Edit stop',exact:true}).click();
 await page.getByRole('form',{name:'Edit stop',exact:true}).getByRole('button',{name:'Cancel',exact:true}).click();
 assert.equal(sent.length,0);
 await openReview(page);
 await page.getByText('Replan this day with Pip',{exact:true}).click();
 const control=page.locator('details.ww-pip-day-replan');
 assert.equal(await control.getByRole('checkbox',{name:/Dinner booking/}).count(),0,'timed stop stays fixed');
 assert.equal(await control.getByRole('checkbox',{name:'Add Osaka Paid Tower'}).count(),width===1280?0:1,'only the explicitly free trip excludes the paid Favorite');
 await control.getByRole('checkbox',{name:'Keep City Garden'}).uncheck();
 await control.getByRole('checkbox',{name:'Add Osaka Library'}).check();
 await control.getByRole('button',{name:'Review new day plan'}).click();
 const review=control.getByRole('region',{name:'Review replanned day',exact:true});
 await review.getByRole('heading',{name:'After'}).waitFor();
 assert.deepEqual(await review.getByRole('list').last().getByRole('listitem').allTextContents(),['Osaka Library','Dinner booking','Science Museum']);
 assert.deepEqual(await read(),original);
 assert.equal(sent.length,1);
 assert.deepEqual(Object.keys(sent[0]),['question','dayReplan']);
 assert.deepEqual(sent[0].dayReplan,{destination:'Osaka',style:'relaxed',places:['Science Museum','Osaka Library']});
 assert.doesNotMatch(JSON.stringify(sent[0]),/PRIVATE HOTEL|Private reference|Dinner booking|City Garden|Aquarium|2026/);
 await review.getByRole('button',{name:'Keep current plan'}).click();
 assert.deepEqual(await read(),original);
 await control.getByRole('button',{name:'Review new day plan'}).click();
 await review.getByRole('heading',{name:'After'}).waitFor();
 await page.evaluate(()=>{
  const k='wanderwhiz.trip.v1', data=JSON.parse(localStorage.getItem(k));
  const pin=data.saved[0];
  data.saved=[{...pin,id:'gallery',name:'Osaka Gallery'}];
  localStorage.setItem(k,JSON.stringify(data));
  window.dispatchEvent(new StorageEvent('storage',{key:k,newValue:JSON.stringify(data),storageArea:localStorage}));
 });
 await review.getByText('This day changed. Get a new suggestion before saving.').waitFor();
 assert.equal(await review.getByRole('button',{name:'Apply new day plan'}).isEnabled(),false);
 await control.getByRole('checkbox',{name:'Add Osaka Gallery'}).check();
 unavailable=true;
 await control.getByRole('button',{name:'Review new day plan'}).click();
 await control.getByText(/straight-line distance instead/).waitFor();
 await review.getByRole('button',{name:'Apply new day plan'}).click();
 await page.getByText('Day plan updated.',{exact:true}).waitFor();
 const updated=await read();
 assert.deepEqual(updated.days[1],original.days[1]);
 assert.equal(updated.days[0].items[1].time,'18:00');
 assert.equal(updated.accommodation,original.accommodation);
 assert.deepEqual(updated.days[0].items.map(x=>x.title),['Science Museum','Dinner booking','Osaka Gallery']);
 await page.reload();
 assert.deepEqual(await read(),updated);
});
