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
 const bookmarks=page.getByRole('navigation',{name:'My Plan bookmarks'});
 const map=bookmarks.getByRole('link',{name:'Map',exact:true});
 await map.focus();await page.keyboard.press('Enter');
 const pin=page.getByRole('button',{name:/^Stop 1: Federation Square/});
 await pin.waitFor();
 const day=bookmarks.getByRole('link',{name:'Day',exact:true});
 await day.focus();await page.keyboard.press('Enter');
 const add=page.getByRole('button',{name:'Add stop',exact:true});
 await add.focus();await page.keyboard.press('Enter');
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
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Settings',exact:true}).click();
 const selector=page.getByRole('combobox',{name:'Switch trip',exact:true});
 await selector.selectOption({label:'Tokyo spring'});
 await page.waitForURL('**/trip/pip/tokyo');
 assert.equal(await page.getByRole('heading',{name:/Tokyo spring/}).isVisible(),true);
 return page;
}
for(const [width,height] of [[320,568],[390,844]])test('the saved-trip Pip action remains easy to reach on the Find places bookmark at '+width,async t=>{
 const page=await openSwitchedTrip(t,width,height);
 const addStop=page.getByRole('button',{name:'Add stop',exact:true});
 await addStop.waitFor();
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Find places',exact:true}).click();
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
for(const [width,height] of [[320,568],[390,844]])test('mobile Pip stays square, floating and draggable when switching trips at '+width,async t=>{
 const page=await openSwitchedTrip(t,width,height);
 const launch=page.getByRole('button',{name:'Ask Pip',exact:true});
 await launch.waitFor();
 assert.equal(await launch.evaluate(el=>getComputedStyle(el).position),'fixed');
 const start=await launch.boundingBox();
 assert.ok(start&&Math.abs(start.width-start.height)<1&&start.width>=44);
 const menu=await page.getByRole('button',{name:'Open navigation'}).boundingBox();
 assert.ok(start.y<75&&menu&&start.x+start.width<=menu.x,'default mobile Pip fits the header slot without covering navigation');
 const client=await page.context().newCDPSession(page);
 const x=Math.round(start.x+start.width/2),y=Math.round(start.y+start.height/2);
 const endX=44,endY=160;
 await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
 for(let i=1;i<=5;i++)await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:Math.round(x+(endX-x)*i/5),y:Math.round(y+(endY-y)*i/5)}]});
 await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await page.waitForFunction(()=>document.querySelector('.pip-launch-float')!==null);
 const dragged=await launch.boundingBox();
 assert.ok(dragged.x<start.x-60&&dragged.y>start.y+60,'drag follows the chosen point from the header');
 assert.equal(await page.getByRole('complementary',{name:'Pip travel assistant'}).count(),0,'dragging must not open the panel');
 const next=page.getByRole('button',{name:'Next day',exact:true});
 await next.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
 assert.equal(Math.round((await launch.boundingBox()).y),Math.round(dragged.y),'launcher stays at the chosen viewport position while the page scrolls');
 const directlyHittable=await next.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});
 assert.equal(directlyHittable,true);
 await client.detach();
 await page.reload();
 const restored=await launch.boundingBox();
 assert.equal(Math.round(restored.x),Math.round(dragged.x),'drag position survives reload');
 await next.click();
 await page.getByRole('heading',{name:'Day 2 · 2027-05-03'}).waitFor();
 await launch.tap();
 await page.getByRole('complementary',{name:'Pip travel assistant'}).getByRole('textbox',{name:'Ask Pip'}).waitFor();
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
