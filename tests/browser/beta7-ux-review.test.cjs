const {openPlanPage}=require('./my-plan-navigation.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Use an isolated local server.');
async function setup(t,width,height,mobile=false){
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
 page.setDefaultTimeout(8000);
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 return page;
}
test('sample navigation and stop cancellation preserve keyboard focus; map pins identify places',async t=>{
 const page=await setup(t,1280,800);
 await page.goto(base);
 const sample=page.getByRole('link',{name:'See the sample plan',exact:true});
 await sample.focus();await page.keyboard.press('Enter');
 const tripHeading=page.getByRole('heading',{name:'Melbourne, Australia',level:1,exact:true});
 assert.equal(await tripHeading.evaluate(el=>el===document.activeElement),true);
 // Desktop has the map and itinerary visible together.
 await openPlanPage(page,'Map');
 const pin=page.getByRole('button',{name:/^Stop 1: Federation Square/});
 await pin.waitFor();
 await openPlanPage(page,'Day');
 await require('./my-plan-navigation.cjs').enterEditMode(page);
 const add=page.getByRole('button',{name:'Add stop',exact:true});
 await add.focus();await page.keyboard.press('Enter');
 const entry=page.getByRole('button',{name:'Enter a place manually'});await entry.focus();await page.keyboard.press('Enter');
 await page.getByRole('textbox',{name:'Stop name'}).waitFor();
 const cancel=page.getByRole('button',{name:'Cancel',exact:true});
 await cancel.focus();await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.activeElement.textContent.trim()==='Add stop');
 assert.equal(await add.evaluate(el=>el===document.activeElement),true);
});
async function openSwitchedTrip(t,width,height){
 const page=await setup(t,width,height,true);
 await page.addInitScript(()=>{
  const key='wander.pip.itineraries.v1';if(localStorage.getItem(key))return;
  localStorage.setItem(key,JSON.stringify([
   {id:'rome',name:'Rome spring',destination:'Rome',startDate:'2027-05-01',currency:'EUR',budget:0,days:[{items:[]},{items:[]}]},
   {id:'tokyo',name:'Tokyo spring',destination:'Tokyo',startDate:'2027-05-02',currency:'JPY',budget:0,days:[{items:[]},{items:[]}]},
  ]));
 });
 await page.goto(base+'/trip/pip/rome');
 await openPlanPage(page,'Settings');
 const selector=page.getByRole('combobox',{name:'Switch trip',exact:true});
 await selector.selectOption({label:'Tokyo spring'});
 await page.waitForURL('**/trip/pip/tokyo');
 assert.equal(await page.getByRole('heading',{name:/Tokyo spring/}).isVisible(),true);
 return page;
}
for(const [width,height] of [[320,568],[390,844]])test('the saved-trip Pip action remains easy to reach on the Find places bookmark at '+width,async t=>{
 const page=await openSwitchedTrip(t,width,height);
 await require('./my-plan-navigation.cjs').enterEditMode(page);
 const addStop=page.getByRole('button',{name:'Add stop',exact:true});
 await addStop.waitFor();
 await openPlanPage(page,'Find places');
 const draft=page.getByRole('button',{name:'Draft with Pip',exact:true});
 await draft.waitFor();
 assert.equal(await addStop.isVisible(),false,'the discovery bookmark has no duplicate day tools');
 await draft.evaluate(el=>el.scrollIntoView({block:'center'}));
 const box=await draft.boundingBox();
 assert.ok(box&&box.height>=44&&box.y>=0&&box.y+box.height<=height+1,JSON.stringify(box));
 const unobstructed=await draft.evaluate(el=>{
  const {left,right,bottom}=el.getBoundingClientRect();
  return [left+8,(left+right)/2,right-8].every(x=>el.contains(document.elementFromPoint(x,bottom-8)));
 });
 assert.equal(unobstructed,true,'the floating launcher must not cover the trip action');
 await draft.tap();
 const dialog=page.getByRole('dialog',{name:'Plan the open time'});
 await dialog.getByText('MY TRIP · Tokyo, Japan',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'Close Pip draft'}).tap();
});
for(const [width,height] of [[320,568],[390,844]])test('mobile trip has one unobstructed contextual Pip entry after switching and reload at '+width,async t=>{
 const page=await openSwitchedTrip(t,width,height);
 const launch=page.getByRole('navigation',{name:'Plan navigation'}).getByRole('button',{name:'Ask Pip',exact:true});
 await launch.waitFor();assert.equal(await page.getByRole('button',{name:'Ask Pip',exact:true}).count(),1);
 const start=await launch.boundingBox();assert.ok(start&&start.height>=44&&start.x>=0&&start.x+start.width<=width);
 assert.notEqual(await launch.evaluate(el=>getComputedStyle(el).position),'fixed');
 const next=page.getByRole('button',{name:'Next day',exact:true});await next.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
 assert.ok(await next.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}));
 await page.reload();await launch.waitFor();await next.click();await page.getByRole('heading',{name:'Day 2 · 2027-05-03'}).waitFor();
 await launch.tap();await page.getByRole('complementary',{name:'Pip travel assistant'}).getByRole('textbox',{name:'Ask Pip'}).waitFor();
});
test('a floating Pip tap opens chat without clicking the page underneath',async t=>{
 const page=await setup(t,390,844,true);
 await page.goto(base+'/help');
 await page.getByRole('button',{name:'Ask Pip',exact:true}).waitFor();
 await page.evaluate(()=>{
  const b=document.createElement('button');
  b.id='tap-behind-pip';b.textContent='Underlying test control';
  const r=document.querySelector('.pip-launch').getBoundingClientRect();
  b.style.cssText='position:fixed;left:'+r.left+'px;top:'+r.top+'px;width:'+r.width+'px;height:'+r.height+'px;z-index:1099';
  b.addEventListener('click',()=>{document.body.dataset.tapBehindPip='yes';});
  document.body.append(b);
 });
 await page.getByRole('button',{name:'Ask Pip',exact:true}).tap();
 await page.getByRole('complementary',{name:'Pip travel assistant'}).waitFor();
 assert.equal(await page.locator('body').getAttribute('data-tap-behind-pip'),null);
});
test('spending keeps the selected date without a notes shortcut or expense currency prompt',async t=>{
 const page=await setup(t,390,844,true);
 await page.goto(base+'/trip?spendingDate=2026-11-15#trip-spending');
 await page.getByRole('region',{name:'Monthly spending calendar'}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Day notes',exact:true}).count(),0);
 assert.equal(await page.getByRole('dialog',{name:'Travel-day currency reminder'}).count(),0);
 assert.equal(await page.getByLabel('Log date').inputValue(),'2026-11-15');
});
