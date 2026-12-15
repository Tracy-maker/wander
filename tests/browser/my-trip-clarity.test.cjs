const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Use a local server.');
const key='wander.pip.itineraries.v1';
const tile=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+AULsAAAAASUVORK5CYII=','base64');
const day1='Federation Square with a longer place name';
for(const width of [320,390,1280]){
 test('My Trip makes the selected stops reachable at '+width,async t=>{
  const browser=await chromium.launch({headless:true,...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width,height:width<700?780:900}});
  await page.route('**/v1/forecast*',r=>r.abort());
  await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:tile}));
  await page.addInitScript(({key,day1})=>{
   if(localStorage.getItem(key))return;
   const saved=(id,title,latitude,longitude)=>({id,title,time:'Morning',category:'Sightseeing',estimate:null,place:{id,name:title,latitude,longitude}});
   localStorage.setItem(key,JSON.stringify([
    {id:'simple-trip',name:'Our family trip',destination:'Melbourne, Australia',currency:'AUD',budget:80,startDate:'2027-04-15',days:[
     {id:'day-a',items:[saved('a',day1,-37.8179,144.9691),saved('b','Town Hall',-37.8151,144.9661)]},
     {id:'day-b',items:[saved('c','State Library',-37.8100,144.9652),saved('d','Queen Victoria Market',-37.8071,144.9568)]},
    ]},
   ]));
  },{key,day1});
  await page.goto(base+'/trip');
  assert.deepEqual(await page.getByRole('navigation',{name:'My Trip sections'}).locator('strong').allTextContents(),['Trips','Favorites','Spending']);
  await page.getByRole('link',{name:/Our family trip/}).click();
  const details=page.getByRole('region',{name:'Itinerary',exact:true});
  await page.getByRole('heading',{name:'Our family trip',exact:true}).waitFor();
  await page.getByRole('heading',{name:'Day 1 · 2027-04-15',exact:true}).waitFor();
  const add=details.getByRole('button',{name:'Add stop',exact:true});
  const first=page.getByRole('list',{name:'Stops for this day'}).getByRole('heading',{name:day1,exact:true});
  assert.ok((await add.boundingBox()).height>=43.9,'primary action must be easy to tap');
  const firstY=(await first.boundingBox()).y;
  assert.ok(firstY<780||width>=700,'first stop belongs in the initial phone viewport');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const calendar=page.getByRole('region',{name:'Trip calendar'});
  assert.equal(await calendar.isVisible(),false);
  const dateNav=details.locator('.ww-trip-day-nav');
  await dateNav.getByText('Choose from calendar',{exact:true}).click();
  await calendar.getByRole('button',{name:/16.*Day 2/}).click();
  await page.getByRole('heading',{name:'Day 2 · 2027-04-16',exact:true}).waitFor();
  assert.equal(await calendar.isVisible(),false,'choosing a day must not require View Day');
  await page.getByRole('heading',{name:'State Library',exact:true}).waitFor();
  if(width<700){
   const mapButton=dateNav.getByRole('button',{name:'Map',exact:true});
   assert.ok((await mapButton.boundingBox()).height>=43.9);
   await mapButton.click();
   const pane=page.getByRole('region',{name:"Map of this day's confirmed stops"});
   const canvas=pane.locator('.leaflet-container');
   await canvas.waitFor();
   assert.ok((await canvas.boundingBox()).height>=240,'map usable without opening route planner');
   await pane.getByText('No route drawn.',{exact:true}).waitFor();
   await pane.getByRole('button',{name:'Show a route',exact:true}).waitFor();
   await page.getByRole('button',{name:'List',exact:true}).click();
  }else{
   const map=await page.getByRole('region',{name:"Map of this day's confirmed stops"}).boundingBox();
   const schedule=await page.getByRole('region',{name:'Schedule',exact:true}).boundingBox();
   assert.ok(map.width>schedule.width && Math.abs(map.y-schedule.y)<2);
  }
  await add.click();
  assert.equal(await page.getByLabel('Time (optional)',{exact:true}).isVisible(),false);
  await page.getByText('Add time or details (optional)',{exact:true}).click();
  assert.equal(await page.getByLabel('Time (optional)',{exact:true}).isVisible(),true);
  await page.getByLabel('Stop name',{exact:true}).fill('Temporary place');
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  assert.equal(await page.getByRole('heading',{name:'Temporary place',exact:true}).count(),0);
  await page.getByRole('button',{name:'Reorder stops',exact:true}).click();
  await page.getByRole('button',{name:'Move Queen Victoria Market up'}).click();
  const titles=await page.getByRole('list',{name:'Stops for this day'}).getByRole('heading').allTextContents();
  assert.deepEqual(titles,['Queen Victoria Market','State Library']);
  await page.reload();await page.getByRole('heading',{name:'Day 2 · 2027-04-16',exact:true}).waitFor();
  assert.deepEqual(await page.getByRole('list',{name:'Stops for this day'}).getByRole('heading').allTextContents(),titles);
 });
}
