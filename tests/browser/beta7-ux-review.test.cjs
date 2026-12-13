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
 const tripHeading=page.getByRole('heading',{name:'Trip plan',exact:true});
 assert.equal(await tripHeading.evaluate(el=>el===document.activeElement),true);
 const pin=page.getByRole('button',{name:/^Stop 1: Circular Quay/});
 await pin.waitFor();
 const add=page.getByRole('button',{name:'Add stop',exact:true});
 await add.focus();await page.keyboard.press('Enter');
 await page.getByRole('textbox',{name:'Stop name'}).waitFor();
 const cancel=page.getByRole('button',{name:'Cancel',exact:true});
 await cancel.focus();await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.activeElement.textContent.trim()==='Add stop');
 assert.equal(await add.evaluate(el=>el===document.activeElement),true);
});
for(const [width,height] of [[320,568],[390,844]])test('mobile Pip does not intercept next day and stays available after switching at '+width,async t=>{
 const page=await setup(t,width,height,true);
 await page.addInitScript(()=>{
  const key='wander.pip.itineraries.v1';if(localStorage.getItem(key))return;
  localStorage.setItem(key,JSON.stringify([
   {id:'rome',name:'Rome spring',destination:'Rome',startDate:'2027-05-01',currency:'EUR',budget:0,days:[{items:[]},{items:[]}]},
   {id:'tokyo',name:'Tokyo spring',destination:'Tokyo',startDate:'2027-05-02',currency:'JPY',budget:0,days:[{items:[]},{items:[]}]},
  ]));
 });
 await page.goto(base+'/trip/pip/rome');
 const launch=page.getByRole('button',{name:'Ask Pip',exact:true});
 await launch.waitFor();
 assert.equal(await launch.evaluate(el=>getComputedStyle(el).position),'static');
 const selector=page.getByRole('combobox',{name:'Switch trip',exact:true});
 await selector.selectOption({label:'Tokyo spring'});
 await page.waitForURL('**/trip/pip/tokyo');
 assert.equal(await selector.inputValue(),'tokyo');
 const draft=page.getByRole('button',{name:'Draft with Pip',exact:true});
 await draft.waitFor();
 const box=await draft.boundingBox();
 assert.ok(box.y+box.height<=height+1,JSON.stringify(box));
 await draft.tap();
 const dialog=page.getByRole('dialog',{name:'Plan the open time'});
 await dialog.getByText('MY TRIP · Tokyo',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'Close Pip draft'}).tap();
 const next=page.getByRole('button',{name:'Next day',exact:true});
 await next.scrollIntoViewIfNeeded();
 await next.evaluate(el=>window.scrollBy(0,el.getBoundingClientRect().top-(innerHeight-42)));
 const directlyHittable=await next.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});
 assert.equal(directlyHittable,true);
 await next.tap();
 await page.getByRole('heading',{name:'Day 2 · 2027-05-03'}).waitFor();
 await launch.tap();
 await page.getByRole('complementary',{name:'Pip travel assistant'}).getByRole('textbox',{name:'Ask Pip'}).waitFor();
});
test('a floating Pip tap opens chat without clicking the page underneath',async t=>{
 const page=await setup(t,390,844,true);
 await page.goto(base+'/help');
 await page.evaluate(()=>{
  const b=document.createElement('button');
  b.id='tap-behind-pip';b.textContent='Underlying test control';
  b.style.cssText='position:fixed;right:8px;bottom:8px;width:70px;height:70px;z-index:1099';
  b.addEventListener('click',()=>{document.body.dataset.tapBehindPip='yes';});
  document.body.append(b);
 });
 await page.getByRole('button',{name:'Ask Pip',exact:true}).tap();
 await page.getByRole('complementary',{name:'Pip travel assistant'}).waitFor();
 assert.equal(await page.locator('body').getAttribute('data-tap-behind-pip'),null);
});
test('spending note shortcut keeps the selected date and does not open expense currency prompt',async t=>{
 const page=await setup(t,390,844,true);
 await page.goto(base+'/trip?spendingDate=2026-11-15#trip-spending');
 await page.getByRole('button',{name:'Day notes',exact:true}).tap();
 const note=page.getByRole('group',{name:'Notes for the selected day'});
 assert.equal(await note.evaluate(el=>el===document.activeElement),true);
 await note.getByRole('button',{name:'Add note',exact:true}).waitFor();
 assert.equal(await page.getByRole('dialog',{name:'Travel-day currency reminder'}).count(),0);
 assert.equal(await page.getByLabel('Log date').inputValue(),'2026-11-15');
});
