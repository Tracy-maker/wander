const {openPlanPage,addStop:openStopEditor,openStay,openMenu,stopAction}=require('./my-plan-navigation.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {join}=require('node:path');
const {readFile}=require('node:fs/promises');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');

const itineraryKey='wander.pip.itineraries.v1';
const actualKey='wanderwhiz.trip.v1';
const tile=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+AULsAAAAASUVORK5CYII=','base64');
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const heading=(p,name)=>p.getByRole('heading',{name,exact:true});
const day=p=>p.locator('select[aria-label="Itinerary day"]');
const dayOptions=p=>p.getByRole('button',{name:'Calendar',exact:true});
const options=(p,title)=>p.getByLabel('Options for '+title,{exact:true});
const stops=p=>p.getByRole('list',{name:'Stops for this day'}).getByRole('heading');
const seed=async(p,useTiles=false,extraSaved=[])=>{
 if(!useTiles)await p.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:tile}));
 await p.addInitScript(({itineraryKey,actualKey,extraSaved})=>{
  if(localStorage.getItem('flexible-e2e'))return;
  localStorage.setItem('flexible-e2e','yes');
  const park={id:'park',name:'Royal Botanic Gardens',latitude:-37.8304,longitude:144.9804};
  const market={id:'market',name:'Queen Victoria Market',latitude:-37.8077,longitude:144.9569};
  const art={id:'gallery',name:'National Gallery of Victoria',latitude:-37.8226,longitude:144.9691};
  localStorage.setItem(actualKey,JSON.stringify({currency:'AUD',currencyManual:true,saved:[
   {...park,kind:'attraction',address:'Birdwood Avenue'},{...market,kind:'food',address:'Queen Street'},{...art,kind:'attraction',address:'St Kilda Road'},...extraSaved
  ],expenses:[{id:'train',name:'Train already paid',amount:2250,day:'2027-04-26',category:'Transport',currency:'AUD'}]}));
  const plan={id:'melbourne-legacy',name:'Melbourne city break',destination:'Melbourne',currency:'AUD',budget:500,startDate:'2027-04-26',transport:'Tram and walking',createdAt:'2026-12-11T00:00:00Z',
   conversation:[{role:'You',text:'Private old conversation example'}],days:[{items:[
    {title:'Royal Botanic Gardens',time:'09:00',category:'Outdoors',estimate:0,place:park},
    {title:'Queen Victoria Market',time:'12:00',category:'Food',estimate:25,place:market},
    {title:'National Gallery of Victoria',time:'15:00',category:'Culture',estimate:0,place:art}
   ]},{items:[{title:'Keep tomorrow’s existing brunch',time:'10:30',category:'Food',estimate:20}]}]};
  localStorage.setItem(itineraryKey,JSON.stringify([plan,{...plan,id:'manual',source:'manual',destination:'Geelong',name:'Geelong one day',days:[plan.days[0]]}]));
 },{itineraryKey,actualKey,extraSaved});
};
async function addStop(p,title){
 await openStopEditor(p);
 await p.getByLabel('Stop name',{exact:true}).fill(title);
 await button(p,'Save stop').click();
}
async function move(p,label){
 await p.getByLabel('Move to',{exact:true}).selectOption({label});
 await button(p,'Confirm move').click();
}

test('saved My Trip is flexible across moves, weather days, budget, reload and offline export',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:1280,height:1000},acceptDownloads:true});p.setDefaultTimeout(7000);
 await seed(p);
 await p.goto(base+'/trip');
 await p.getByRole('link',{name:'Melbourne · 2 days'}).click();
 await heading(p,'Day 1 · 2027-04-26').waitFor();
 const calendar=p.getByLabel('Trip calendar',{exact:true}),plans=p.getByRole('region',{name:'Your plans',exact:true});
 assert.equal(await calendar.isVisible(),false,'calendar opens only when requested');
 assert.equal(await plans.isVisible(),false,'settings do not crowd the day view');
 await p.getByRole('button',{name:'Calendar',exact:true}).click();
 await calendar.getByRole('button',{name:'27 Day 2'}).click();
 assert.equal(await calendar.isVisible(),false,'a calendar selection directly returns to the itinerary');
 await heading(p,'Day 2 · 2027-04-27').waitFor();

 await openMenu(p,'Manage dates');await button(p,'Add day').click();
 await heading(p,'Day 3 · 2027-04-28').waitFor();
 await p.getByText(/No stops planned/).waitFor();
 await require('./my-plan-navigation.cjs').enterEditMode(p);await dayOptions(p).click();
 await button(p,'Remove day').click();
 await p.getByRole('group',{name:'Confirm removing day'}).waitFor();
 await button(p,'Confirm day removal').click();
 await heading(p,'Day 2 · 2027-04-27').waitFor();
 assert.equal(await p.getByRole('group',{name:'Confirm removing day'}).count(),0,'an empty day is removed only after explicit confirmation');
 for(let i=0;i<9;i++){await openMenu(p,'Manage dates');await button(p,'Add day').click();}
 await heading(p,'Day 11 · 2027-05-06').waitFor();
 await button(p,'Previous day').click();
 await heading(p,'Day 10 · 2027-05-05').waitFor();
 await require('./my-plan-navigation.cjs').chooseDay(p,{index:0});

 for(let i=4;i<=11;i++)await addStop(p,'Additional stop '+i);
 assert.equal(await stops(p).count(),11);
 await require('./my-plan-navigation.cjs').enterEditMode(p);await options(p,'Additional stop 4').click();
 await button(p,'Edit stop').click();
 await p.getByLabel('Stop name',{exact:true}).fill('Changed coffee stop');
 await p.getByLabel('Time (optional)').fill('13:45');
 await button(p,'Save stop').click();
 await heading(p,'Changed coffee stop').waitFor();
 assert.match(await p.getByRole('region',{name:'Schedule'}).getByText(/13:45/).innerText(),/13:45/);

 await require('./my-plan-navigation.cjs').enterEditMode(p);await options(p,'Additional stop 5').click();
 await button(p,'Remove stop').click();
 await button(p,'Cancel').click();
 assert.equal(await stops(p).count(),11);
 await require('./my-plan-navigation.cjs').enterEditMode(p);await options(p,'Additional stop 5').click();
 await button(p,'Remove stop').click();
 await button(p,'Confirm removal').click();
 assert.equal(await stops(p).count(),10);

 await require('./my-plan-navigation.cjs').enterEditMode(p);await options(p,'Changed coffee stop').click();
 await button(p,'Move to another day').click();
 await move(p,'Day 2 · 2027-04-27');
 await heading(p,'Day 2 · 2027-04-27').waitFor();
 assert.deepEqual(await stops(p).allTextContents(),['Keep tomorrow’s existing brunch','Changed coffee stop']);
 await button(p,'Previous day').click();
 await require('./my-plan-navigation.cjs').enterEditMode(p);await dayOptions(p).click();
 await button(p,'Remove day').click();
 await p.getByRole('group',{name:'Confirm removing day'}).waitFor();
 await button(p,'Move stops instead').click();
 await move(p,'Day 2 · 2027-04-27');
 assert.equal(await stops(p).count(),11,'the destination retains 2 and receives 9');
 assert.deepEqual((await stops(p).allTextContents()).slice(0,5),['Keep tomorrow’s existing brunch','Changed coffee stop','Royal Botanic Gardens','Queen Victoria Market','National Gallery of Victoria']);
 const schedule=p.getByRole('region',{name:'Schedule'});
 assert.ok(await schedule.evaluate(el=>el.querySelectorAll('ol>li').length===11&&document.scrollingElement.scrollHeight>innerHeight));
 await openPlanPage(p,'Map');
 const pins=p.locator('.ww-itinerary-pin');
 await pins.nth(2).waitFor();
 assert.equal(await pins.count(),3);
 assert.equal(await schedule.isVisible(),false);
 await p.waitForFunction(()=>{const el=document.querySelector('.ww-myplan-map-surface');if(!el)return false;const b=el.getBoundingClientRect(),remaining=Math.max(380,Math.floor(innerHeight-(b.top+scrollY)-42));return Math.abs(b.height-remaining)<=2;});
 const canvas=await p.locator('.ww-myplan-map-surface').boundingBox();
 assert.ok(canvas&&canvas.height>=380&&canvas.height<=850,'map uses the remaining viewport without collapsing below a useful height');

 await openPlanPage(p,'Settings');
 await p.getByRole('link',{name:'View trip budget',exact:true}).click();
 await p.getByRole('link',{name:'Stop estimates & budget currency',exact:true}).click();
 await p.getByText('Stop cost estimates (optional)',{exact:true}).click();
 const costForm=p.getByRole('form',{name:'Estimate for Changed coffee stop',exact:true});
 await costForm.getByLabel('Estimated cost for Changed coffee stop (AUD)',{exact:true}).fill('8.5');
 await costForm.getByRole('checkbox',{name:'Use in What If (optional and unpaid)',exact:true}).check();
 await costForm.getByRole('button',{name:'Save estimate',exact:true}).click();
 await costForm.getByText('Estimate saved.',{exact:true}).waitFor();
 await p.getByLabel('Planned budget (AUD)',{exact:true}).fill('720');
 await button(p,'Save planned budget').click();
 assert.equal(await p.getByLabel('Planned budget (AUD)',{exact:true}).inputValue(),'720');
 assert.equal(await p.getByText('Private old conversation example',{exact:true}).count(),0);
 const raw=await p.evaluate(({itineraryKey,actualKey})=>({plans:JSON.parse(localStorage.getItem(itineraryKey)),ledger:JSON.parse(localStorage.getItem(actualKey))}),{itineraryKey,actualKey});
 assert.equal(raw.plans.flatMap(plan=>plan.days.flatMap(day=>day.items)).find(stop=>stop.title==='Changed coffee stop').optionalUnpaidEstimateCurrency,'AUD');
 assert.equal(raw.plans[0].conversation[0].text,'Private old conversation example');
 assert.equal(raw.plans[0].days[0].items.length,0);
 assert.equal(raw.plans[1].name,'Geelong one day');
 assert.equal(raw.ledger.expenses[0].amount,2250);

 await p.reload();
 assert.equal(await p.getByLabel('Planned budget (AUD)',{exact:true}).inputValue(),'720');
 await p.getByRole('region',{name:'Trip budgets',exact:true}).getByRole('link',{name:'Open plan',exact:true}).click();
 await heading(p,'Day 2 · 2027-04-27').waitFor();
 assert.equal(await stops(p).count(),11);
 await openPlanPage(p,'Settings');
 const download=p.waitForEvent('download');
 await button(p,'Download trip plan').click();
 const out=await download;
 const html=await readFile(await out.path(),'utf8');
 assert.match(html,/No stops planned/);assert.match(html,/Day 11/);assert.match(html,/Offline stop overview/);
 assert.doesNotMatch(html,/Private old conversation/);
});

test('compact 390px mobile separates Day and Map and edits old manual plans',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});p.setDefaultTimeout(7000);
 await seed(p);
 await p.goto(base+'/trip/pip/manual');
 await p.getByRole('region',{name:'Itinerary',exact:true}).waitFor();
 assert.equal(await button(p,'Next day').isDisabled(),true);
 await require('./my-plan-navigation.cjs').enterEditMode(p);await dayOptions(p).click();
 assert.equal(await button(p,'Remove day').isDisabled(),true);
 await require('./my-plan-navigation.cjs').enterEditMode(p);await dayOptions(p).click();
 await openPlanPage(p,'Map');
 await p.locator('.ww-itinerary-pin').first().waitFor();
 assert.equal(await p.getByRole('region',{name:'Schedule'}).isVisible(),false);
 await openPlanPage(p,'Day');
 await addStop(p,'New mobile stop');
 await heading(p,'New mobile stop').waitFor();
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 const phoneSchedule=await p.getByRole('region',{name:'Schedule',exact:true}).boundingBox();
 assert.ok(phoneSchedule);
 assert.equal(await p.locator('.ww-myplan-map-surface').isVisible(),false,
  'the Day view focuses the itinerary; the map is available on its separate view');
 const last=options(p,'New mobile stop'),pip=button(p,'Ask Pip');
 await last.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
 assert.notEqual(await pip.evaluate(el=>getComputedStyle(el).position),'fixed','Pip no longer floats over itinerary controls');
 assert.ok(await last.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),'the final action can be scrolled clear of the launcher');
 await last.tap();
 await button(p,'Edit stop').tap();
 await p.getByLabel('Stop name',{exact:true}).waitFor();
});

test('two tabs keep fresh stops and block a stale edit without losing its unsaved field',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:1280,height:900}});
 const old=await context.newPage(),fresh=await context.newPage();
 await seed(old);
 await fresh.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:tile}));
 await old.goto(base+'/trip/pip/melbourne-legacy');
 await fresh.goto(base+'/trip/pip/melbourne-legacy');
 const title='Royal Botanic Gardens';
 await require('./my-plan-navigation.cjs').enterEditMode(old);await options(old,title).click();
 await button(old,'Edit stop').click();
 await old.getByLabel('Stop name',{exact:true}).fill('From the first tab');
 await require('./my-plan-navigation.cjs').enterEditMode(fresh);await options(fresh,title).click();
 await button(fresh,'Edit stop').click();
 await fresh.getByLabel('Stop name',{exact:true}).fill('Newer edit in second tab');
 await button(fresh,'Save stop').click();
 await addStop(fresh,'Added separately');
 await heading(old,'Added separately').waitFor();
 await button(old,'Save stop').click();
 await old.getByRole('alert').filter({hasText:'This stop changed in another tab'}).waitFor();
 assert.equal(await old.getByLabel('Stop name',{exact:true}).inputValue(),'From the first tab');
 await button(old,'Cancel').click();
 await heading(old,'Newer edit in second tab').waitFor();
 assert.equal(await old.getByRole('alert').count(),0);
 await old.reload();
 await heading(old,'Added separately').waitFor();
 await heading(old,'Newer edit in second tab').waitFor();
});

if(process.env.WW_SCREENSHOTS)test('capture actual desktop and mobile itinerary UI',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 for(const [name,viewport,touch] of [['desktop',{width:1280,height:960},false],['mobile',{width:390,height:844},true]]){
  const p=await browser.newPage({viewport,isMobile:touch,hasTouch:touch,deviceScaleFactor:touch?2:1});
  await seed(p,process.env.WW_LIVE_TILES==='1');
  await p.goto(base+'/trip/pip/melbourne-legacy');
  await heading(p,'Day 1 · 2027-04-26').waitFor();
  await addStop(p,'Federation Square photo stop');
  await addStop(p,'Yarra River walk');
  for(let i=0;i<9;i++){await openMenu(p,'Manage dates');await button(p,'Add day').click();}
  await require('./my-plan-navigation.cjs').chooseDay(p,{index:0});
  const panel=p.getByRole('region',{name:'Itinerary',exact:true});
  async function screenshot(path){
   const close=button(p,'Dismiss Pip greeting');
   if(await close.isVisible())await close.click();
   await panel.evaluate(el=>window.scrollTo({top:window.scrollY+el.getBoundingClientRect().top-90,behavior:'instant'}));
   await p.screenshot({path:join(process.env.WW_SCREENSHOTS,path),animations:'disabled'});
  }
  if(name==='desktop'){
   await p.waitForFunction(()=>[...document.querySelectorAll('.leaflet-tile')].some(img=>img.complete&&img.naturalWidth>2),{},{timeout:6500}).catch(()=>{});
  }
  await screenshot('wanderwhiz-trip-'+name+'.png');
  if(name==='mobile'){
   await openPlanPage(p,'Map');
   await p.waitForFunction(()=>[...document.querySelectorAll('.leaflet-tile')].some(img=>img.complete&&img.naturalWidth>2),{},{timeout:6500}).catch(()=>{});
   await screenshot('wanderwhiz-trip-mobile-map.png');
  }
  await p.close();
 }
});

test('local favorites and confirmed map pins follow the trip destination, not the visitor',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:1200,height:950},geolocation:{latitude:28.61,longitude:77.21},permissions:['geolocation']});
 p.setDefaultTimeout(8000);
 await p.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:tile}));
 await p.route('https://photon.komoot.io/api/**',r=>r.fulfill({json:{features:[
  {geometry:{type:'Point',coordinates:[139.7967,35.7148]},properties:{osm_type:'N',osm_id:12,name:'Sensō-ji Temple',city:'Tokyo',countrycode:'JP'}},
  {geometry:{type:'Point',coordinates:[144.9569,-37.8077]},properties:{osm_type:'N',osm_id:13,name:'Melbourne market',countrycode:'AU'}},
 ]}}));
 await p.addInitScript(({itineraryKey,actualKey})=>{
  const pos=(id,name,latitude,longitude)=>({id,name,latitude,longitude,kind:'attraction'});
  if(localStorage.getItem('map-picker-seeded'))return;
  localStorage.setItem('map-picker-seeded','yes');
  localStorage.setItem(actualKey,JSON.stringify({saved:[
   pos('au','Melbourne market',-37.8077,144.9569),pos('fr','Louvre',48.8606,2.3376),pos('cn','Forbidden City',39.9163,116.3972),
  ],currency:'AUD',currencyManual:true}));
  localStorage.setItem(itineraryKey,JSON.stringify(['Japan','Paris, France','Beijing, China'].map((destination,i)=>({
   id:'destination-'+i,name:destination,destination,source:'manual',currency:'AUD',budget:300,startDate:'2027-05-11',
   days:[{items:[{title:'Morning outing',time:'',category:'Walk',estimate:null}]}],
  }))));
 },{itineraryKey,actualKey});
 await p.goto(base+'/trip/pip/destination-0');
 await require('./my-plan-navigation.cjs').enterEditMode(p);await options(p,'Morning outing').click();
 await button(p,'Edit stop').click();
 await p.getByText(/Choose a city in Japan/).waitFor();
 assert.equal(await p.getByLabel('Map location',{exact:true}).count(),0);
 await p.getByText('Choose destination city',{exact:true}).click();
 await p.getByLabel('City name',{exact:true}).fill('Tokyo');
 await button(p,'Search').click();
 await button(p,'Tokyo · JP').click();
 await p.getByRole('form',{name:'Edit stop',exact:true}).getByText(/No saved places near Tokyo/).waitFor();
 assert.match(await p.getByRole('form',{name:'Edit stop',exact:true}).getByRole('link',{name:'Explore Tokyo',exact:true}).getAttribute('href'),/destination=Tokyo/);
 await p.getByLabel('Place name',{exact:true}).fill('Sensō-ji');
 await button(p,'Search').click();
 await button(p,'Use Sensō-ji Temple').click();
 assert.equal(await button(p,'Use Melbourne market').count(),0);
 await button(p,'Save stop').click();
 await p.getByText('Stop updated.',{exact:true}).waitFor();
 let saved=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),itineraryKey);
 assert.equal(saved[0].days[0].items[0].place.name,'Sensō-ji Temple');
 await p.reload();
 await p.getByRole('button',{name:/^Show on map: /}).waitFor();
 for(const [i,place] of [[1,'Louvre'],[2,'Forbidden City']]){
  await p.goto(base+'/trip/pip/destination-'+i);
  await require('./my-plan-navigation.cjs').enterEditMode(p);await options(p,'Morning outing').click();
  await button(p,'Edit stop').click();
  const select=p.getByLabel('Map location',{exact:true});
  assert.deepEqual(await select.locator('option').allTextContents(),['No map location',place]);
 }
});

test('Explore is visible before the stop form and returns Tokyo favorites to the same day',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:1200,height:950},geolocation:{latitude:-37.81,longitude:144.96},permissions:['geolocation']});
 p.setDefaultTimeout(9000);
 await p.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.pathname==='/api/discover'){
   assert.ok(Math.abs(Number(u.searchParams.get('lat'))-35.67)<0.1,'Explore uses Tokyo, not Melbourne');
   return route.fulfill({json:{places:[{id:'tokyo-park',name:'Tokyo Test Park',latitude:35.6901,longitude:139.6667,kind:'park',rating:null}]}});
  }
  if(u.origin===new URL(base).origin)return route.continue();
  if(u.hostname==='tile.openstreetmap.org')return route.fulfill({status:200,contentType:'image/png',body:tile});
  return route.fulfill({status:200,json:{}});
 });
 await p.addInitScript(({itineraryKey,actualKey})=>{
  if(localStorage.getItem('explore-return-seeded'))return;
  localStorage.setItem('explore-return-seeded','yes');
  localStorage.setItem(actualKey,JSON.stringify({saved:[{id:'au',name:'Melbourne Market',latitude:-37.81,longitude:144.96,kind:'food'}],currency:'AUD',currencyManual:true}));
  localStorage.setItem(itineraryKey,JSON.stringify([{id:'explore-return',name:'Japan in two days',destination:'Japan',
   source:'manual',currency:'JPY',budget:10000,startDate:'2027-06-20',days:[{items:[]},{items:[]}]}]));
 },{itineraryKey,actualKey});
 await p.goto(base+'/trip/pip/explore-return');
 await button(p,'Next day').click();
 await heading(p,'Day 2 · 2027-06-21').waitFor();
 assert.equal(await p.getByRole('link',{name:'Log spending for this day',exact:true}).count(),0);
 assert.equal(await p.getByText('Not estimated yet',{exact:true}).count(),0);
 await openStay(p,'Add stay & transport');
 await p.getByLabel('Transport (optional)',{exact:true}).fill('Flight to Tokyo, then metro');
 await p.getByRole('button',{name:'Save stay & transport',exact:true}).click();
 await p.reload();
 await openStay(p,'Stay & transport');await button(p,'Edit stay & transport').click();
 assert.equal(await p.getByLabel('Transport (optional)',{exact:true}).inputValue(),'Flight to Tokyo, then metro');
 await p.getByLabel('Transport (optional)',{exact:true}).fill('');
 await p.getByRole('button',{name:'Save stay & transport',exact:true}).click();
 assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k))[0].transport,itineraryKey),'');
 await button(p,'Close').click();
 await heading(p,'Day 2 · 2027-06-21').waitFor();
 assert.equal(await p.getByRole('textbox',{name:'Stop name',exact:true}).count(),0);
 await openPlanPage(p,'Find places');
 await button(p,'Choose city to explore').click();
 await p.getByRole('combobox',{name:'City name',exact:true}).fill('Tokyo');
 await button(p,'Search').click();
 await button(p,'Tokyo · JP').click();
 await p.getByRole('form',{name:'Add a stop',exact:true}).getByRole('link',{name:'Explore Tokyo',exact:true}).click();
 await p.waitForURL(/attractions.*destination=Tokyo/);
 await button(p,'Save Tokyo Test Park').click();
 await button(p,'Unsave Tokyo Test Park').waitFor();
 await p.goBack();
 assert.match(await p.getByRole('region',{name:'Find places',exact:true}).getByRole('combobox',{name:'Add places to'}).locator('option:checked').innerText(),/Day 2 · 2027-06-21/);
 const favorites=p.getByRole('region',{name:'Saved places for this city',exact:true});
 await favorites.getByText('Tokyo Test Park',{exact:true}).waitFor();
 assert.equal(await favorites.getByText('Melbourne Market',{exact:true}).count(),0);
 await button(p,'Add Tokyo Test Park to this day').click();
 await button(p,'Tokyo Test Park already on this day').waitFor();
 await openPlanPage(p,'Day');
 await heading(p,'Tokyo Test Park').waitFor();
 assert.equal(await p.getByRole('textbox',{name:'Stop name',exact:true}).count(),0);
 await p.getByRole('button',{name:/^Show on map: /}).waitFor();
});

for(const width of [390,1280])test('change a single place without changing its time or other stops at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width,height:900}});p.setDefaultTimeout(8000);
 await seed(p,false,[{id:'library',name:'State Library',kind:'attraction',latitude:-37.8098,longitude:144.9649}]);
 await p.goto(base+'/trip/pip/melbourne-legacy');
 const edit=()=>stopAction(p,'Queen Victoria Market','Change place for Queen Victoria Market');
 const form=p.getByRole('form',{name:'Change place',exact:true});
 await edit();
 await form.getByLabel('Map location',{exact:true}).selectOption('park');
 await form.getByRole('button',{name:'Save replacement'}).click();
 await p.getByRole('alert').getByText(/already on this day/).waitFor();
 await form.getByLabel('Map location',{exact:true}).selectOption('library');
 assert.equal(await form.getByLabel('Stop name',{exact:true}).inputValue(),'State Library');
 assert.equal(await form.getByLabel('Time (optional)').inputValue(),'12:00');
 assert.equal(await form.getByLabel(/Estimated cost/).count(),0);
 await form.getByRole('button',{name:'Cancel',exact:true}).click();
 await heading(p,'Queen Victoria Market').waitFor();
 await edit();
 await form.getByLabel('Map location',{exact:true}).selectOption('library');
 await form.getByRole('button',{name:'Save replacement'}).click();
 await heading(p,'State Library').waitFor();
 await p.reload();
 await heading(p,'State Library').waitFor();
 assert.deepEqual(await stops(p).allTextContents(),['Royal Botanic Gardens','State Library','National Gallery of Victoria']);
 const result=await p.evaluate(key=>JSON.parse(localStorage.getItem(key)).find(v=>v.id==='melbourne-legacy'),itineraryKey);
 assert.equal(result.days[0].items[1].time,'12:00');
 assert.equal(result.days[0].items[1].estimate,null);
 assert.equal(result.days[1].items[0].title,'Keep tomorrow’s existing brunch');
});
