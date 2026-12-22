const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
if(!['localhost','127.0.0.1'].includes(base.hostname))throw Error('Use only a local fixture');
const tile=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+AULsAAAAASUVORK5CYII=','base64');
const coords=Array.from({length:7},(_,i)=>[1.29+i*.002,103.85+i*.002]);
const leg={mode:'CAR',distance:340,geometrySource:'street_network',legGeometry:{points:'o}zFoskxRkKfI'}};
async function fixture(t,kind){
 const browser=await chromium.launch(); t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const requests=[];
 await page.route('**/*',r=>new URL(r.request().url()).origin===base.origin?r.continue():r.abort());
 await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:tile}));
 await page.route('**/api/route-estimate',r=>{
  if(r.request().method()==='GET')return r.fulfill({json:kind==='batch'?{version:1,regions:[],geoapifyFallback:{maxWaypoints:10}}:
   {version:1,regions:[{id:'singapore-fixture',bounds:[1.15,1.52,103.6,104.12],modes:['car'],maxConcurrentLegs:1}]}});
  const input=r.request().postDataJSON(); requests.push(input);
  const route={totalSeconds:60,legs:[leg]};
  if(kind==='batch')return r.fulfill({json:{status:'partial',coverage:'partial',routes:[],segments:Array.from({length:6},(_,index)=>index===2
   ?{index,status:'no_verified_route'}:{index,status:'ok',region:'singapore-fixture',route})}});
  return r.fulfill({json:{status:'ok',coverage:'network',region:'singapore-fixture',routes:[route]}});
 });
 await page.addInitScript(({coords,kind})=>{
  const items=coords.map(([latitude,longitude],i)=>{const id='s'+i,title='Singapore stop '+(i+1);return {id,title,time:'Morning',estimate:null,
   ...(kind==='gap'&&i===3?{}:{place:{id,name:title,latitude,longitude}})};});
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'sg-drive-fixture',destination:'Singapore',currency:'SGD',budget:100,
   startDate:'2026-12-22',days:[{items}]}]));
 },{coords,kind});
 await page.goto(base.origin+'/trip/pip/sg-drive-fixture');
 await page.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
 await page.getByRole('button',{name:'Drive',exact:true}).click();
 return {page,requests};
}
test('Singapore multi-stop drive displays only indexed confirmed paths from a partial ordered response',async t=>{
 const {page,requests}=await fixture(t,'batch');
 await page.getByRole('button',{name:'Show route',exact:true}).click();
 await page.getByText('Only part of the day could be verified',{exact:true}).waitFor();
 await page.getByText(/5 of 6 legs verified. A full-day travel time isn’t available/).waitFor();
 assert.equal(requests.length,1);
 assert.equal(requests[0].mode,'car');
 assert.equal(requests[0].waypoints.length,5);
 assert.equal(await page.locator('path.ww-route-line-drive').count(),5);
 assert.equal(await page.getByText(/min total travel/).count(),0);
 const failures=page.getByRole('list',{name:'Unverified connections'});
 await failures.getByText('Singapore stop 3 → Singapore stop 4',{exact:true}).waitFor();
});
test('missing Singapore pin allows only explicit checks on truly adjacent confirmed road stops',async t=>{
 const {page,requests}=await fixture(t,'gap');
 await page.getByRole('button',{name:'Check known connections',exact:true}).click();
 await page.getByText(/4 of 6 legs verified/).waitFor();
 assert.equal(requests.length,4);
 const observed=requests.map(row=>[row.origin,row.destination]);
 const verified=[0,1,4,5].map(i=>[coords[i],coords[i+1]]);
 const rounded=rows=>rows.map(row=>row.map(point=>point.map(n=>Number(n.toFixed(5)))));
 assert.deepEqual(rounded(observed),rounded(verified));
 assert.equal(await page.getByText(/min total travel/).count(),0);
});
