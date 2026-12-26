const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Run locally only.');
const storage='wander.pip.itineraries.v1';
const start='2031-02-10';
async function setup(t,width){
 const browser=await chromium.launch({executablePath:process.env.TEST_CHROME||undefined});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:820},hasTouch:width<=390,isMobile:width<=390});
 const calls=[];
 await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
 await page.route('**/api/discover?*',route=>{
  const query=new URL(route.request().url()).searchParams;
  calls.push(Object.fromEntries(query));
  const food=query.get('type')==='restaurants';
  const places=Array.from({length:35},(_,i)=>({
   id:(food?'dining':'walk')+i,name:(food?'Dalian restaurant ':'Dalian attraction ')+i,
   latitude:38.916+i/13000,longitude:121.615+i/16000,
   source:'Test listing',kind:food?(i%4===0?'cafe':'restaurant'):'museum',rating:food?(i===0?2:4.5):null,admission:'free'
  }));
  places.unshift({id:'other-city',name:'Wrong city',latitude:-37.81,longitude:144.96,source:'Test listing'});
  return route.fulfill({json:{places}});
 });
 await page.route('**/api/events?*',r=>r.fulfill({json:{events:[],holidays:[]}}));
 return {page,calls};
}
const plans=(page)=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]'),storage);

for(const width of [390,1280])test('an explicit free trip keeps free-only suggestions after saving and reopening at '+width,async t=>{
 const {page}=await setup(t,width);
 await page.route('**/api/discover?*',route=>{
  const food=new URL(route.request().url()).searchParams.get('type')==='restaurants';
  return route.fulfill({json:{places:food?[]:['paid','free'].map((admission,i)=>({
   id:'dalian-'+admission,name:admission==='free'?'Free museum':'Paid museum',kind:'museum',admission,
   latitude:38.915+i/10000,longitude:121.615,source:'Synthetic test listing'
  }))}});
 });
 const legacy={id:'old-dalian',destination:'Dalian',name:'Earlier Dalian trip',budget:0,currency:'CNY',startDate:start,days:[{items:[]}]};
 await page.addInitScript(({key,legacy})=>{
  if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify([legacy]));
 },{key:storage,legacy});
 async function reviewDraft(scope,freeOnly,opensWithDraft=false){
  if(scope===page&&new URL(page.url()).pathname.startsWith('/trip/pip/')) await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Find places',exact:true}).click();
  if(!opensWithDraft)await scope.getByRole('button',{name:'Draft with Pip',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Plan the open time'});
  if(!opensWithDraft)await dialog.getByRole('button',{name:'Make a draft'}).click();
  await dialog.getByRole('heading',{name:'Review your draft'}).waitFor();
  await dialog.getByText('Free museum',{exact:true}).waitFor();
  assert.equal(await dialog.getByText('Paid museum',{exact:true}).count(),freeOnly?0:1);
  await dialog.getByRole('button',{name:'Close Pip draft'}).click();
 }
 if(width===390){
  await page.goto(base+'/trip');
  await page.getByRole('button',{name:'Ask Pip to plan',exact:true}).click();
  const pip=page.getByRole('region',{name:'Plan a trip with Pip'});
  await pip.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
  await pip.getByRole('button',{name:'Next',exact:true}).tap();
  await pip.getByLabel('Destination',{exact:true}).fill('Dalian');
  await pip.getByRole('button',{name:'Next',exact:true}).tap();
  await pip.getByLabel('Start date').fill(start);
  await pip.getByRole('button',{name:'Next',exact:true}).tap();
  await pip.getByRole('button',{name:'2 days',exact:true}).tap();
  await pip.getByRole('button',{name:'Free activities only'}).tap();
  await page.waitForURL('**/trip/draft/*');
  await reviewDraft(page,true,true);
  assert.deepEqual(await plans(page),[legacy]);
  await page.getByRole('button',{name:'Save dates for manual planning',exact:true}).tap();
 }else{
  await page.goto(base+'/trip#trip-starter');
  const form=page.getByRole('form',{name:'Create a starter itinerary'});
  await form.getByLabel('Destination',{exact:true}).fill('Dalian');
  await form.getByLabel('Start date').fill(start);
  await form.getByText('Optional trip details',{exact:true}).click();
  await form.getByRole('combobox',{name:'Budget choice'}).selectOption('free');
  if(!await form.getByLabel('Departure city',{exact:true}).inputValue())await form.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
  await form.getByRole('button',{name:'Review trip',exact:true}).click();
  const review=page.getByRole('region',{name:'Review your trip'});
  await reviewDraft(review,true);
  assert.deepEqual(await plans(page),[legacy]);
  await review.getByRole('button',{name:'Save to My Trip'}).click();
 }
 await page.waitForURL('**/trip/pip/*');
 await page.reload();
 await reviewDraft(page,true);
 const [saved,unchanged]=await plans(page);
 assert.equal(saved.budgetIntent,'free');
 assert.deepEqual(unchanged,legacy);
 assert.ok(saved.days.every(d=>d.items.length===0),'closing review never applied stops');
 const savedURL=page.url();
 await page.goto(base+'/trip/pip/old-dalian');
 await reviewDraft(page,false);
 await page.goto(savedURL);
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Settings',exact:true}).click();
 await page.getByRole('link',{name:'View trip budget',exact:true}).click();
 const budget=page.getByRole('form',{name:'Edit planned budget'});
 await budget.getByLabel('Planned budget (CNY)').fill('100');
 await budget.getByRole('button',{name:'Save planned budget'}).click();
 await budget.getByText(/Budget saved/).waitFor();
 assert.equal((await plans(page))[0].budget,100);
 assert.equal((await plans(page))[0].budgetIntent,undefined);
 await page.goto(savedURL);
 await reviewDraft(page,false);
});

test('mobile: fill five Dalian days with no favorites, decline one suggestion, retain the existing stop',async t=>{
 const {page,calls}=await setup(t,390);
 await page.addInitScript(({key,startDate})=>{
  if(localStorage.getItem(key))return;
  const days=Array.from({length:5},(_,index)=>({items:index===0?[{id:'kept-1',title:'Original lunch',time:'10:00–15:00',category:'Food',estimate:null}]:[]}));
  localStorage.setItem(key,JSON.stringify([{id:'dalian-five',destination:'Dalian',currency:'CNY',startDate,days,budget:0}]));
 },{key:storage,startDate:start});
 await page.goto(base+'/trip/pip/dalian-five');
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Find places',exact:true}).click();
 await page.getByRole('button',{name:'Draft with Pip',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Plan the open time'});
 await dialog.getByRole('button',{name:'Make a draft'}).click();
 await dialog.getByRole('heading',{name:'Review your draft'}).waitFor();
 assert.equal(await dialog.getByRole('region',{name:/Draft for Day/}).count(),5);
 assert.equal(await dialog.getByText(/Wrong city/).count(),0);
 assert.equal(await dialog.getByRole('region',{name:'Draft for Day 1'}).getByText(/10:30 · Morning|12:30 · Lunch|14:30 · Afternoon/).count(),0);
 assert.equal(await dialog.getByRole('region',{name:'Draft for Day 2'}).getByText(/12:30 · Lunch/).count(),1);
 assert.equal((await plans(page))[0].days.flatMap(d=>d.items).length,1);
 assert.ok(await page.evaluate(()=>{const d=document.querySelector('dialog[open]');return d.getBoundingClientRect().width<=innerWidth&&d.scrollWidth<=d.clientWidth;}));
 const excluded=dialog.getByRole('region',{name:'Draft for Day 2'}).getByRole('checkbox').first();
 const omitted=await excluded.locator('..').locator('strong').textContent();
 await excluded.uncheck();
 await dialog.getByRole('button',{name:/Add [0-9]+ selected/}).click();
 await dialog.waitFor({state:'hidden'});
 const [plan]=await plans(page),all=plan.days.flatMap(d=>d.items);
 assert.deepEqual(all.filter(x=>x.id==='kept-1').map(x=>x.title),['Original lunch']);
 assert.equal(all.some(x=>x.title===omitted),false);
 assert.equal(new Set(all.filter(x=>x.place).map(x=>x.place.id)).size,all.filter(x=>x.place).length);
 assert.equal(plan.days[0].items.some(x=>x.category==='Sightseeing'),false,'the existing 10:00–15:00 stop takes precedence');
 assert.ok(plan.days.slice(1).every(day=>day.items.some(x=>x.category==='Sightseeing')));
 assert.ok(plan.days.every(day=>day.items.length<=6));
 assert.equal(calls.length,2);
 assert.ok(calls.every(c=>Number(c.lat)>38&&Number(c.lng)>121));
});

test('desktop: draft ten days in Make a trip before saving, with optional budget and lodging chosen by the traveler',async t=>{
 const {page}=await setup(t,1200);
 await page.context().grantPermissions(['geolocation']);
 await page.context().setGeolocation({latitude:-37.8136,longitude:144.9631});
 await page.route('**/api/city-guide?*',route=>route.fulfill({json:{city:{name:'Melbourne',zone:'Australia/Melbourne',country:'AU',lat:-37.81,lng:144.96}}}));
 await page.goto(base+'/trip#trip-starter');
 const form=page.getByRole('form',{name:'Create a starter itinerary'});
 await form.getByText('Optional trip details',{exact:true}).click();
 await form.getByRole('button',{name:'Use my current city'}).click();
 await form.getByText('Departure city set. You can change it.').waitFor();
 await form.getByLabel('Destination',{exact:true}).fill('大连');
 await form.getByLabel('Start date').fill(start);
 await form.getByLabel('Days',{exact:true}).fill('10');
 await form.getByLabel(/Where you’re staying/).fill('My own stay');
 await form.getByText('Add places or draft with Pip',{exact:true}).click();
 await form.getByRole('button',{name:'Draft with Pip'}).click();
 const dialog=page.getByRole('dialog',{name:'Plan the open time'});
 await dialog.getByRole('heading',{name:'Review your draft'}).waitFor();
 await dialog.getByRole('radio',{name:'Full day'}).check();
 await dialog.getByRole('checkbox',{name:'Include an optional evening idea'}).check();
 await dialog.getByRole('button',{name:'Make a draft'}).click();
 await dialog.getByRole('heading',{name:'Review your draft'}).waitFor();
 assert.equal(await dialog.getByRole('region',{name:/Draft for Day/}).count(),10);
 assert.equal(await dialog.getByRole('region',{name:'Draft for Day 10'}).getByText('Evening free time',{exact:true}).count(),1);
 assert.deepEqual(await plans(page),[]);
 await dialog.getByRole('button',{name:/Add [0-9]+ selected/}).click();
 assert.deepEqual(await plans(page),[]);
 await page.getByRole('button',{name:'Save to My Trip'}).click();
 await page.waitForURL('**/trip/pip/*');
 const [plan]=await plans(page);
 assert.equal(plan.departureCity,'Melbourne, Australia');
 assert.equal(plan.destination,'Dalian, China');
 assert.equal(plan.accommodation,'My own stay');
 assert.equal(plan.budget,0);
 assert.equal(plan.days.length,10);
 assert.ok(plan.days.every(day=>day.items.length<=8));
 assert.equal(plan.days.some(day=>day.items.some(stop=>stop.title==='Evening free time')),false);
});

test('sparse catalog gives each of five days a different place; a restaurant outage never invents a venue',async t=>{
 const {page}=await setup(t,390);
 await page.route('**/api/discover?*',route=>{
  const food=new URL(route.request().url()).searchParams.get('type')==='restaurants';
  if(food)return route.fulfill({status:503,json:{error:'test outage'}});
  return route.fulfill({json:{places:Array.from({length:5},(_,i)=>({
   id:'sight'+i,name:'Real listing '+i,latitude:38.915+i/10000,longitude:121.615,source:'Test listing',kind:'museum'
  }))}});
 });
 await page.addInitScript(({key,startDate})=>{
  localStorage.setItem(key,JSON.stringify([{id:'sparse',destination:'Dalian',currency:'CNY',startDate,
   days:Array.from({length:5},()=>({items:[]})),budget:0}]));
 },{key:storage,startDate:start});
 await page.goto(base+'/trip/pip/sparse');
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Find places',exact:true}).click();
 await page.getByRole('button',{name:'Draft with Pip',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Plan the open time'});
 await dialog.getByRole('button',{name:'Make a draft'}).click();
 await dialog.getByRole('heading',{name:'Review your draft'}).waitFor();
 assert.equal(await dialog.getByText(/listings couldn’t load/).count(),1);
 for(let i=1;i<=5;i++){
  const day=dialog.getByRole('region',{name:'Draft for Day '+i});
  assert.equal(await day.getByText('Real listing '+(i-1),{exact:true}).count(),1);
  assert.equal(await day.getByText('Lunch break',{exact:true}).count(),1);
  assert.equal(await day.getByText('Dinner break',{exact:true}).count(),1);
 }
 await dialog.getByRole('button',{name:'Close Pip draft'}).click();
 assert.equal((await plans(page))[0].days.flatMap(d=>d.items).length,0);
});

test('switching to a second saved trip keeps Pip available for this trip and for a separate new trip',async t=>{
 const {page,calls}=await setup(t,390);
 page.setDefaultTimeout(3500);
 await page.addInitScript(({key,startDate})=>{
  if(localStorage.getItem(key))return;
  localStorage.setItem(key,JSON.stringify([
   {id:'first-test',name:'First holiday',destination:'Melbourne',currency:'AUD',startDate,budget:0,days:[{items:[{id:'first-stop',title:'Keep first stop',time:'09:00',category:'Explore'}]}]},
   {id:'second-test',name:'Second holiday',destination:'China',currency:'CNY',startDate,budget:0,days:[{items:[]},{items:[]}]},
  ]));
 },{key:storage,startDate:start});
 await page.goto(base+'/trip/pip/first-test');
 const first=await plans(page);
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Find places',exact:true}).click();
 const primary=page.getByRole('button',{name:'Draft with Pip',exact:true});
 await primary.waitFor();
 await primary.scrollIntoViewIfNeeded();
 assert.ok(await primary.evaluate(el=>{const box=el.getBoundingClientRect();return box.top>=0&&box.bottom<=innerHeight;}));
 await primary.tap();
 const firstDialog=page.getByRole('dialog',{name:'Plan the open time'});
 await firstDialog.getByText('MY TRIP · Melbourne, Australia',{exact:true}).waitFor();
 await firstDialog.getByRole('button',{name:'Close Pip draft'}).tap();
 await firstDialog.waitFor({state:'hidden'});
 assert.deepEqual(await plans(page),first);
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Settings',exact:true}).click();
 await page.getByRole('combobox',{name:'Switch trip',exact:true}).selectOption({label:'Second holiday'});
 await page.waitForURL('**/trip/pip/second-test');
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Settings',exact:true}).click();
 const tools=page.getByRole('group',{name:'Start a separate trip'});
 await tools.getByRole('button',{name:'Plan with Pip',exact:true}).click();
 await page.getByRole('region',{name:'Plan a trip with Pip'}).waitFor();
 assert.deepEqual(await plans(page),first);
 await page.keyboard.press('Escape');
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Find places',exact:true}).click();
 await primary.scrollIntoViewIfNeeded();
 assert.ok(await primary.evaluate(el=>{const box=el.getBoundingClientRect();return box.top>=0&&box.bottom<=innerHeight;}));
 await primary.tap();
 const chooser=page.getByRole('form',{name:'Choose a city for Pip',exact:true});
 await chooser.getByLabel('City name').fill('Dalian');
 await chooser.getByRole('button',{name:'Search',exact:true}).click();
 await chooser.getByRole('button',{name:'Dalian · CN',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Plan the open time'});
 await dialog.getByText('MY TRIP · Dalian, China',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'Make a draft'}).click();
 await dialog.getByRole('heading',{name:'Review your draft'}).waitFor();
 assert.equal(await dialog.getByRole('region',{name:/Draft for Day/}).count(),2);
 assert.deepEqual(await plans(page),first);
 await dialog.getByRole('button',{name:/Add [1-9][0-9]* selected/}).click();
 await dialog.waitFor({state:'hidden'});
 const updated=await plans(page);
 assert.deepEqual(updated.find(p=>p.id==='first-test'),first.find(p=>p.id==='first-test'));
 const second=updated.find(p=>p.id==='second-test');
 assert.ok(second.days.every(day=>day.items.length>0));
 assert.ok(second.days.flatMap(day=>day.items).every(stop=>stop.title.includes('Dalian')));
 assert.equal(calls.length,2);
 assert.ok(calls.every(call=>Number(call.lat)>38&&Number(call.lng)>121));
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

test('an unreadable trip list is not displayed as a brand-new My Trip and is not overwritten',async t=>{
 const {page}=await setup(t,390);
 await page.addInitScript(key=>localStorage.setItem(key,'{broken-backup'),storage);
 await page.goto(base+'/trip#trip-plans');
 await page.getByRole('alert').filter({hasText:'This browser couldn’t read all saved trips.'}).waitFor();
 assert.equal(await page.getByRole('heading',{name:'Plan your first trip'}).count(),0);
 assert.equal(await page.evaluate(k=>localStorage.getItem(k),storage),'{broken-backup');
});

test('three saved trips keep their own city and stops through failure, retry, cancel, and confirm',async t=>{
 const {page}=await setup(t,390);
 await page.addInitScript(({key,startDate})=>{
  if(localStorage.getItem(key))return;
  localStorage.setItem(key,JSON.stringify([
   ['first','Trip One','Melbourne','AUD'],['second','Trip Two','Dalian','CNY'],['third','Trip Three','Tokyo','JPY'],
  ].map(([id,name,destination,currency])=>({id,name,destination,currency,startDate,budget:0,days:[{items:[]}]}))));
 },{key:storage,startDate:start});
 let failDalian=true;
 const searched=[];
 await page.route('**/api/discover?*',route=>{
  const query=new URL(route.request().url()).searchParams,lat=Number(query.get('lat')),lng=Number(query.get('lng'));
  const city=lat<0?'Melbourne':lat>37?'Dalian':'Tokyo';
  searched.push(city);
  if(city==='Dalian'&&failDalian)return route.fulfill({status:503,json:{message:'offline'}});
  return route.fulfill({json:{places:[{id:city+query.get('type'),name:city+' example '+query.get('type'),latitude:lat,longitude:lng,source:'Synthetic acceptance catalogue',kind:'park'}]}});
 });
 await page.goto(base+'/trip#trip-plans');
 const plansList=page.getByRole('region',{name:'Saved itineraries',exact:true});
 await plansList.getByRole('link',{name:/Trip One/}).tap();
 const unchanged=await plans(page);
 const button=page.getByRole('button',{name:'Draft with Pip',exact:true});
 const dialog=page.getByRole('dialog',{name:'Plan the open time'});
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Find places',exact:true}).click();
 await button.tap();await dialog.getByText('MY TRIP · Melbourne, Australia',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'Close Pip draft'}).tap();
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Settings',exact:true}).click();
 await page.getByRole('combobox',{name:'Switch trip',exact:true}).selectOption({label:'Trip Two'});
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Find places',exact:true}).click();
 await button.tap();await dialog.getByText('MY TRIP · Dalian, China',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'Make a draft'}).tap();
 await dialog.getByRole('alert').filter({hasText:'Place listings are unavailable'}).waitFor();
 assert.deepEqual(await plans(page),unchanged);
 failDalian=false;
 await dialog.getByRole('button',{name:'Try again',exact:true}).tap();
 await dialog.getByRole('heading',{name:'Review your draft'}).waitFor();
 await dialog.getByRole('button',{name:'Close Pip draft'}).tap();
 assert.deepEqual(await plans(page),unchanged);
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Find places',exact:true}).click();
 await button.tap();await dialog.getByRole('button',{name:'Make a draft'}).tap();
 await dialog.getByRole('button',{name:/Add [0-9]+ selected/}).tap();
 await dialog.waitFor({state:'hidden'});
 const saved=await plans(page);
 assert.ok(saved.find(p=>p.id==='second').days[0].items.some(stop=>stop.title.includes('Dalian')));
 assert.deepEqual(saved.filter(p=>p.id!=='second'),unchanged.filter(p=>p.id!=='second'));
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Settings',exact:true}).click();
 await page.getByRole('combobox',{name:'Switch trip',exact:true}).selectOption({label:'Trip Three'});
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Find places',exact:true}).click();
 await button.tap();await dialog.getByText('MY TRIP · Tokyo, Japan',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'Make a draft'}).tap();
 await dialog.getByRole('heading',{name:'Review your draft'}).waitFor();
 assert.ok(await dialog.getByText('Tokyo example attractions',{exact:true}).count()>0);
 assert.ok(searched.includes('Tokyo')&&searched.includes('Dalian'));
 assert.deepEqual(await plans(page),saved);
});

for(const width of [390,1280])test('Pip shows the unsaved draft, then opens and lists the saved trip at '+width,async t=>{
 const {page}=await setup(t,width);
 const press=el=>width===390?el.tap():el.click();
 const wizard=page.getByRole('region',{name:'Plan a trip with Pip'});
 async function prepare(){
  await page.goto(base+'/trip#trip-plans');
  await press(page.getByRole('button',{name:'Ask Pip to plan',exact:true}));
  await wizard.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
  await press(wizard.getByRole('button',{name:'Next',exact:true}));
  await wizard.getByLabel('Destination',{exact:true}).fill('Dalian');
  await press(wizard.getByRole('button',{name:'Next',exact:true}));
  await wizard.getByLabel('Start date',{exact:true}).fill(start);
  await press(wizard.getByRole('button',{name:'Next',exact:true}));
  await press(wizard.getByRole('button',{name:'2 days',exact:true}));
  await press(wizard.getByRole('button',{name:'Decide later',exact:true}));
  await page.waitForURL('**/trip/draft/*');
  const dialog=page.getByRole('dialog',{name:'Plan the open time'});
  await dialog.getByRole('heading',{name:'Review your draft'}).waitFor();
  await press(dialog.getByRole('button',{name:/^Add [0-9]+ selected to draft$/}));
  const preview=page.getByRole('region',{name:'Draft itinerary'});
  await page.getByRole('status').filter({hasText:'Nothing is saved until you choose Save to My Trip.'}).waitFor();
  await preview.getByText(/Dalian attraction/).first().waitFor();
  assert.equal(await page.getByText('Trip saved',{exact:true}).count(),0);
  assert.deepEqual(await plans(page),[]);
  await page.reload();
  await preview.getByText(/Dalian attraction/).first().waitFor();
 }
 await prepare();
 await press(page.getByRole('link',{name:'Back to My Trip',exact:true}));
 assert.deepEqual(await plans(page),[]);
 await press(page.getByRole('link',{name:/Continue .* draft/}));
 await page.getByRole('region',{name:'Draft itinerary'}).getByText(/Dalian attraction/).first().waitFor();
 await press(page.getByRole('button',{name:'Save to My Trip',exact:true}));
 await page.waitForURL('**/trip/pip/*');
 await page.getByRole('status').filter({hasText:'Trip saved'}).waitFor();
 const [saved,...others]=await plans(page);
 assert.deepEqual(others,[]);
 assert.equal(saved.destination,'Dalian, China');
 assert.equal(saved.days.length,2);
 assert.ok(saved.days.every(day=>day.items.some(stop=>stop.title.includes('Dalian'))));
 await press(page.getByRole('link',{name:'Go to My Trip',exact:true}));
 const list=page.getByRole('region',{name:'Saved itineraries',exact:true});
 const savedLink=list.getByRole('link',{name:saved.destination+' · '+saved.days.length+' days · '+saved.name,exact:true});
 await savedLink.waitFor();
 assert.equal(await savedLink.getAttribute('href'),'/trip/pip/'+encodeURIComponent(saved.id));
 await page.reload();
 await savedLink.waitFor();
 await press(savedLink);
 await page.waitForURL('**/trip/pip/'+encodeURIComponent(saved.id));
 assert.deepEqual(await plans(page),[saved]);
});

test('the My Trip planning button responds even while Pip is waiting for a chat reply',async t=>{
 const {page}=await setup(t,390);
 let release;
 const wait=new Promise(resolve=>{release=resolve;});
 t.after(()=>release());
 await page.route('**/api/travel-agent',async route=>{
  await wait;
  try{await route.fulfill({json:{answer:'Stale test response must not interrupt planning.'}});}catch{/* request was cancelled */}
 });
 await page.goto(base+'/trip#trip-plans');
 await page.getByRole('button',{name:'Ask Pip',exact:true}).tap();
 const panel=page.getByRole('complementary',{name:'Pip travel assistant'});
 const question='Tell me a fun fact about steam locomotives.';
 await panel.getByLabel('Ask Pip',{exact:true}).fill(question);
 const pending=page.waitForRequest(req=>new URL(req.url()).pathname==='/api/travel-agent',{timeout:4000});
 await panel.getByRole('button',{name:'Send',exact:true}).tap();
 await pending;
 await panel.getByText(/Generating/).waitFor();
 await panel.getByRole('button',{name:'Minimise Pip'}).tap();
 await page.getByRole('button',{name:'Ask Pip to plan',exact:true}).tap();
 await panel.getByRole('region',{name:'Plan a trip with Pip'}).waitFor();
 await panel.getByRole('button',{name:'Open chat while planning',exact:true}).tap();
 await panel.getByText(/paused the earlier reply/).waitFor();
 assert.equal(await panel.getByLabel('Ask Pip',{exact:true}).inputValue(),question);
 release();
 assert.deepEqual(await plans(page),[]);
 assert.equal(await panel.getByText('Stale test response must not interrupt planning.').count(),0);
});

test('a distant hotel only restricts its affected days while keeping the original plan',async t=>{
 const {page}=await setup(t,390);
 const legacy={id:'dalian-tokyo',destination:'Dalian',currency:'CNY',budget:0,startDate:start,days:[{items:[]},{items:[]},{items:[]}]};
 await page.addInitScript(({key,legacy})=>{
  if(localStorage.getItem(key))return;
  localStorage.setItem(key,JSON.stringify([legacy]));
  localStorage.setItem('wander.trip.stays.v1.guest:dalian-tokyo',JSON.stringify({schema:1,kind:'wanderwhiz-accommodation',tripId:legacy.id,stays:[{id:'hotel',name:'Tokyo hotel',checkIn:'2031-02-11',checkOut:'2031-02-12',point:{name:'Tokyo hotel',latitude:35.68,longitude:139.76,confirmation:'user-confirmed'},estimate:null}]}));
 },{key:storage,legacy});
 await page.goto(base+'/trip/pip/dalian-tokyo');
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Find places',exact:true}).click();
 await page.getByRole('button',{name:'Draft with Pip',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Plan the open time'});
 await dialog.getByRole('button',{name:'Make a draft'}).click();
 await dialog.getByRole('heading',{name:'Review your draft'}).waitFor();
 assert.ok(await dialog.getByRole('region',{name:'Draft for Day 1'}).getByRole('checkbox').count()>0);
 for(const day of [2,3]){
  const region=dialog.getByRole('region',{name:'Draft for Day '+day});
  await region.getByText(/accommodation is outside the confirmed trip-city area/).waitFor();
  assert.equal(await region.getByRole('checkbox').count(),0);
 }
 await dialog.getByRole('button',{name:'Close Pip draft'}).click();
 assert.deepEqual(await plans(page),[legacy]);
});
