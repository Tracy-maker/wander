const {enterEditMode:enterTripEdit}=require('./my-plan-navigation.cjs');
const {openPlanPage,addStop}=require('./my-plan-navigation.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Run against a local server only.');
const key='wander.pip.itineraries.v1';
const tile=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+AULsAAAAASUVORK5CYII=','base64');
const names=['Garden walk','Market lunch','Gallery late visit'];
const laterOrder=[names[2],names[0],names[1]];
const button=(page,name)=>page.getByRole('button',{name,exact:true});
const schedule=page=>page.getByRole('list',{name:'Stops for this day',exact:true});
const order=page=>schedule(page).getByRole('heading').allTextContents();
const row=(page,name)=>schedule(page).getByRole('listitem').filter({has:page.getByRole('heading',{name,exact:true})});
async function seed(page){
 page.setDefaultTimeout(7500);
 await page.route('https://tile.openstreetmap.org/**',route=>route.fulfill({status:200,contentType:'image/png',body:tile}));
 await page.addInitScript(({key,names})=>{
  if(localStorage.getItem(key))return;
  const stop=(title,time,id,latitude,longitude)=>({title,time,category:'Sightseeing',estimate:10,place:{id,name:title,latitude,longitude}});
  localStorage.setItem(key,JSON.stringify([{id:'sample-order',destination:'Melbourne',currency:'AUD',budget:100,startDate:'2027-11-06',
   days:[{items:[stop(names[0],'Morning','garden',-37.8305,144.9796),stop(names[1],'12:00','market',-37.8076,144.9568),stop(names[2],'Evening','gallery',-37.8222,144.9691)]},
   {items:[{title:'Keep tomorrow intact',time:'10:00',estimate:5,category:'Food'}]}]}]));
 },{key,names});
 await page.goto(base+'/trip/pip/sample-order');
 await schedule(page).getByRole('heading',{name:names[2],exact:true}).waitFor();
}

test('desktop handle drags stop 3 to position 1 and updates numbered pins without drawing straight routes',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1280,height:980}});
 await seed(page);
 const marker=page.locator('.ww-itinerary-pin');
 const lines=page.locator('.leaflet-overlay-pane path');
 await openPlanPage(page,'Map');
 await marker.filter({hasText:'3'}).waitFor();
 assert.equal(await lines.count(),0,'the map must not imply a route before one is checked');
 await openPlanPage(page,'Day');
 assert.equal(await page.locator('.ww-itinerary-grip:visible').count(),0);
 await enterTripEdit(page);await button(page,'Reorder stops').click();
 const source=button(page,'Drag '+names[2]+' to reorder');
 // Bring both the source grip and destination row into view before the pointer goes down.
 await schedule(page).evaluate(list=>list.scrollIntoView({block:'center',behavior:'instant'}));
 const from=await source.boundingBox();
 const to=await row(page,names[0]).boundingBox();
 assert.ok(from&&to,'the drag grip and the target row are visible');
 const start={x:from.x+from.width/2,y:from.y+from.height/2};
 const end={x:to.x+45,y:to.y+7};
 await page.mouse.move(start.x,start.y);
 await page.mouse.down();
 await page.mouse.move(start.x+12,start.y,{steps:3});
 await page.mouse.move(end.x,end.y,{steps:15});
 await page.mouse.move(end.x+1,end.y);
 await page.mouse.up();
 await page.getByRole('status').filter({hasText:'Moved '+names[2]+' to stop 1 of 3.'}).waitFor();
 assert.deepEqual(await order(page),laterOrder);
 assert.match(await row(page,names[2]).innerText(),/Evening/);
 await openPlanPage(page,'Map');
 await marker.first().waitFor();
 const [pin]=await marker.evaluateAll((elements,name)=>elements.filter(el=>el.title.endsWith(name)).map(el=>({name:el.title,number:el.textContent})),names[2]);
 assert.deepEqual(pin,{name:'1 · '+names[2],number:'1'});
 assert.equal(await lines.count(),0,'reordering must not draw a straight route');
 await openPlanPage(page,'Day');
 await page.reload();
 await schedule(page).getByRole('heading',{name:names[2]}).waitFor();
 assert.deepEqual(await order(page),laterOrder);
 await require('./my-plan-navigation.cjs').stepDay(page,1);
 assert.deepEqual(await order(page),['Keep tomorrow intact']);
 await require('./my-plan-navigation.cjs').stepDay(page,-1);
 await enterTripEdit(page);await page.getByLabel('Options for '+names[0],{exact:true}).click();
 await button(page,'Remove stop').click();
 await button(page,'Confirm removal').click();
 assert.deepEqual(await order(page),[names[2],names[1]]);
 await addStop(page);
 await page.getByLabel('Stop name',{exact:true}).fill('Added after reordering');
 await button(page,'Save stop').click();
 assert.deepEqual(await order(page),[names[2],names[1],'Added after reordering']);
});

test('touch reordering uses deliberate buttons with no visible draggable handles and keeps keyboard focus',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await seed(page);
 assert.equal(await page.locator('.ww-itinerary-grip:visible').count(),0);
 await enterTripEdit(page);await button(page,'Reorder stops').tap();
 const up=button(page,'Move '+names[2]+' up');
 await up.tap();
 await page.waitForFunction(name=>document.activeElement?.getAttribute('aria-label')===name,'Move '+names[2]+' up');
 await up.press('Enter');
 assert.deepEqual(await order(page),laterOrder);
 assert.equal(await up.getAttribute('aria-disabled'),'true');
 await up.press('Enter');
 assert.deepEqual(await order(page),laterOrder);
 await button(page,'Done reordering').tap();
 assert.equal(await up.count(),0);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
});
