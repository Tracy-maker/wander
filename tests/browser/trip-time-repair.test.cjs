const {openReview}=require('./my-plan-navigation.cjs');
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Use a local test app only.');
const tripKey='wander.pip.itineraries.v1';
const spendingKey='wanderwhiz.trip.v1';

async function fixture(t,width){
 const browser=await chromium.launch();
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:760},reducedMotion:'reduce'});
 page.setDefaultTimeout(8000);
 await page.clock.setFixedTime(new Date('2030-06-11T00:00:00Z'));
 await page.addInitScript(({tripKey,spendingKey})=>{
  if(localStorage.getItem(tripKey))return;
  const stop=(id,title,time,category)=>({id,title,time,category,estimate:null});
  const trip={id:'repair-fixture',name:'Day with a clash',destination:'Tokyo, Japan',source:'manual',currency:'JPY',budget:0,startDate:'2030-06-12',
   days:[{id:'first',items:[stop('walk','Riverside walk','09:00–10:30','Outdoor'),stop('gallery','Gallery','10:00–11:00','Indoor'),stop('lunch','Lunch','Noon','Food')]},
    {id:'two',items:[stop('park','Park','09:00','Outdoor')]}]};
  const other={...trip,id:'other-fixture',name:'Other trip',destination:'Osaka, Japan'};
  localStorage.setItem(tripKey,JSON.stringify([trip,other]));
  localStorage.setItem(spendingKey,JSON.stringify({currency:'AUD',expenses:[]}));
 },{tripKey,spendingKey});
 let aiCalls=0;
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin!==new URL(base).origin)return route.abort();
  if(u.pathname==='/api/travel-agent'){aiCalls++;return route.fulfill({status:503,json:{message:'Test AI offline'}});}
  if(u.pathname.startsWith('/api/'))return route.fulfill({json:{places:[],cities:[]}});
  return route.continue();
 });
 await page.goto(base+'/trip/pip/repair-fixture');
 const snapshot=()=>page.evaluate(({tripKey,spendingKey})=>[localStorage.getItem(tripKey),localStorage.getItem(spendingKey)],{tripKey,spendingKey});
 await openReview(page);
 const review=page.locator('details.ww-trip-decision-review');
 await review.getByText('Check this day’s plan',{exact:true}).click();
 const clash=review.getByRole('listitem').filter({hasText:'Overlapping stop times'});
 await clash.getByText('Riverside walk · Gallery',{exact:false}).waitFor();
 return {page,review,clash,snapshot,aiCalls:()=>aiCalls};
}

for(const width of [390,1280])test('time conflict options preview, cancel and save only the selected stop with AI offline at '+width,async t=>{
 const {page,review,clash,snapshot,aiCalls}=await fixture(t,width);
 const before=await snapshot();
 const launch=clash.getByRole('button',{name:'Review time options'});
 await launch.click();
 await clash.getByRole('button',{name:'Preview Gallery at 10:30–11:30',exact:true}).click();
 await clash.getByRole('heading',{name:'Preview time change'}).waitFor();
 await clash.getByText('Before: 10:00–11:00 · After: 10:30–11:30').waitFor();
 await clash.getByText('1 other stop(s) lack an exact time', {exact:false}).waitFor();
 assert.deepEqual(await snapshot(),before);
 await clash.getByRole('button',{name:'Cancel time change'}).click();
 assert.deepEqual(await snapshot(),before);
 assert.equal(await launch.evaluate(e=>e===document.activeElement),true);
 await launch.click();
 await clash.getByRole('button',{name:'Preview Gallery at 10:30–11:30',exact:true}).click();
 await clash.getByRole('button',{name:'Confirm time change'}).click();
 await page.getByText('Time change saved.',{exact:true}).waitFor();
 assert.equal(await review.getByRole('heading',{name:/Overlapping stop times/}).count(),0);
 const [stored,spending]=await snapshot(),old=JSON.parse(before[0]),next=JSON.parse(stored);
 const first=next.find(p=>p.id==='repair-fixture'),second=next.find(p=>p.id==='other-fixture'),rawFirst=old.find(p=>p.id==='repair-fixture');
 assert.deepEqual(first.days[0].items.map(x=>[x.id,x.time]),[['walk','09:00–10:30'],['gallery','10:30–11:30'],['lunch','Noon']]);
 assert.deepEqual(first.days[1].items.map(x=>[x.id,x.time]),rawFirst.days[1].items.map(x=>[x.id,x.time]));
 assert.deepEqual(second,old.find(p=>p.id==='other-fixture'));
 assert.equal(spending,before[1]);
 assert.equal(aiCalls(),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 await page.reload();
 await require('./my-plan-navigation.cjs').openPlanPage(page,'Day');
 await page.getByRole('region',{name:'Schedule',exact:true}).getByText(/10:30–11:30/).first().waitFor();
});

test('confirming a stale time preview preserves the newer browser record',async t=>{
 const {page,clash,snapshot}=await fixture(t,390);
 await clash.getByRole('button',{name:'Review time options'}).click();
 await clash.getByRole('button',{name:'Preview Gallery at 10:30–11:30',exact:true}).click();
 await page.evaluate(tripKey=>{
  const rows=JSON.parse(localStorage.getItem(tripKey));
  rows[0].days[0].items[0].title='Riverside changed in another tab';
  localStorage.setItem(tripKey,JSON.stringify(rows));
 },tripKey);
 const newer=await snapshot();
 await clash.getByRole('button',{name:'Confirm time change'}).click();
 await clash.getByRole('alert').filter({hasText:'The change was not saved.'}).waitFor();
 assert.deepEqual(await snapshot(),newer);
});
