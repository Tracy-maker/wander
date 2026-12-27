const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
if(!['localhost','127.0.0.1'].includes(base.hostname))throw Error('Use only a local fixture');
test('hiding the route map stops new legs, retains verified strokes and preserves the travel mode',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});
 let count=0,startHeld,release,completed=false;
 const held=new Promise(resolve=>{startHeld=resolve;});
 const gate=new Promise(resolve=>{release=resolve;});
 await page.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.origin!==base.origin)return r.abort();
  if(u.pathname!=='/api/route-estimate')return u.pathname.startsWith('/api/')?r.fulfill({status:503,json:{}}):r.continue();
  if(r.request().method()==='GET')return r.fulfill({json:{version:1,regions:[{id:'singapore-fixture',bounds:[1.15,1.52,103.6,104.12],modes:['car'],maxConcurrentLegs:1}]}});
  if(++count===2){startHeld();await gate;}
  return r.fulfill({json:{status:'ok',coverage:'network',region:'singapore-fixture',routes:[{totalSeconds:60,legs:[{mode:'CAR',distance:340,geometrySource:'street_network',legGeometry:{points:'o}zFoskxRkKfI'}}]}]}}).catch(e=>{if(completed)throw e;});
 });
 await page.addInitScript(()=>{
  const items=Array.from({length:4},(_,i)=>{const id='s'+i,title='Singapore stop '+(i+1);return {id,title,time:'Morning',estimate:null,place:{id,name:title,latitude:1.29+i*.002,longitude:103.85+i*.002}};});
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'sg-hide',destination:'Singapore',currency:'SGD',budget:100,startDate:'2027-04-06',days:[{items}]}]));
 });
 await page.goto(base.origin+'/trip/pip/sg-hide');
 const tabs=page.getByRole('navigation',{name:'My Plan bookmarks'});
 await tabs.getByRole('link',{name:'Map',exact:true}).click();
 const drive=page.getByRole('button',{name:'Drive',exact:true});
 await drive.click();
 await page.getByRole('button',{name:'Show route',exact:true}).click();
 await held;
 await tabs.getByRole('link',{name:'Day',exact:true}).click();
 await page.getByRole('heading',{name:'Schedule',exact:true}).waitFor();
 release();
 await tabs.getByRole('link',{name:'Map',exact:true}).click();
 await page.getByText(/Driving directions are ready for 1 of 3 connections/).waitFor();
 assert.equal(count,2,'a later leg is never dispatched after leaving the map');
 assert.equal(await drive.getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('.ww-route-line-drive').count(),1);
 assert.equal(await page.getByText(/min total travel/).count(),0);
 completed=true;
 await page.getByRole('button',{name:'Show route',exact:true}).click();
 await page.getByText('Route for all 4 stops',{exact:true}).waitFor();
 await tabs.getByRole('link',{name:'Settings',exact:true}).click();
 await tabs.getByRole('link',{name:'Map',exact:true}).click();
 await page.getByText('Route for all 4 stops',{exact:true}).waitFor();
 assert.equal(count,4,'the verified first connection is reused; only interrupted and unchecked connections are requested');
 assert.equal(await page.locator('.ww-route-line-drive').count(),3);
});
