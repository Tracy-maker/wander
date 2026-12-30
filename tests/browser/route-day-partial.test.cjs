const {openRouteDetails}=require('./route-results-ui.cjs');
const {openPlanPage}=require('./my-plan-navigation.cjs');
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
  if(r.request().method()==='GET')return r.fulfill({json:['batch','partialQuota','rejected','quota','unavailable'].includes(kind)?{version:1,regions:[],geoapifyFallback:{maxWaypoints:10}}:
   {version:1,regions:[{id:'singapore-fixture',bounds:[1.15,1.52,103.6,104.12],modes:['car'],maxConcurrentLegs:1}]}});
  const input=r.request().postDataJSON(); requests.push(input);
  const route={totalSeconds:60,legs:[leg]};
  if(['batch','partialQuota'].includes(kind)&&input.waypoints?.length)return r.fulfill({json:{status:'partial',coverage:'partial',routes:[],segments:Array.from({length:6},(_,index)=>index===2
   ?{index,status:'no_verified_route'}:{index,status:'ok',region:'singapore-fixture',route})}});
  if(['rejected','quota','unavailable'].includes(kind)&&input.waypoints?.length)return r.fulfill({json:{status:kind==='unavailable'?'unavailable':'no_verified_route',routes:[]}});
  if(['quota','partialQuota'].includes(kind))return r.fulfill({json:{status:'unavailable',routes:[],notice:'geoapify_daily_limit'}});
  if(kind==='rejected'&&(Math.abs(input.destination[0]-coords[5][0])<1e-5||Math.abs(input.origin[0]-coords[5][0])<1e-5))return r.fulfill({json:{status:'no_verified_route',routes:[]}});
  return r.fulfill({json:{status:'ok',coverage:'network',region:'singapore-fixture',routes:[route]}});
 });
 await page.addInitScript(({coords,kind})=>{
  const items=coords.map(([latitude,longitude],i)=>{const id='s'+i,title='Singapore stop '+(i+1);return {id,title,time:'Morning',estimate:null,
   ...(kind==='gap'&&i===3?{}:{place:{id,name:title,latitude,longitude}})};});
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'sg-drive-fixture',destination:'Singapore',currency:'SGD',budget:100,
   startDate:'2026-12-22',days:[{items}]}]));
 },{coords,kind});
 await page.goto(base.origin+'/trip/pip/sg-drive-fixture');
 await openPlanPage(page,'Map');
 await page.getByRole('button',{name:'Drive',exact:true}).click();
 return {page,requests};
}
test('Singapore multi-stop drive displays only indexed confirmed paths from a partial ordered response',async t=>{
 const {page,requests}=await fixture(t,'batch');
 await page.getByRole('button',{name:'Show route',exact:true}).click();await openRouteDetails(page);
 await page.getByText('Some driving directions are ready',{exact:true}).waitFor();
 await page.getByText(/Driving directions are ready for 5 of 6 connections. The total travel time is still unknown/).waitFor();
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
 await page.getByRole('button',{name:'Check known connections',exact:true}).click();await openRouteDetails(page);
 await page.getByText(/Driving directions are ready for 4 of 6 connections/).waitFor();
 assert.equal(requests.length,4);
 const observed=requests.map(row=>[row.origin,row.destination]);
 const verified=[0,1,4,5].map(i=>[coords[i],coords[i+1]]);
 const rounded=rows=>rows.map(row=>row.map(point=>point.map(n=>Number(n.toFixed(5)))));
 assert.deepEqual(rounded(observed),rounded(verified));
 assert.equal(await page.getByText(/min total travel/).count(),0);
});

test('rejected seven-stop batch offers one explicit individual connection recovery and retains verified legs',async t=>{
 const {page,requests}=await fixture(t,'rejected');
 await page.getByRole('button',{name:'Show route',exact:true}).click();await openRouteDetails(page);
 await page.getByText('We couldn’t map the whole drive',{exact:true}).waitFor();
 await page.getByText(/Some places may be away from a public road or in a pedestrian-only area/).waitFor();
 assert.equal(requests.length,1,'no automatic metered fan-out');
 await page.getByRole('button',{name:'Show available driving routes',exact:true}).click();await openRouteDetails(page);
 await page.getByText(/Driving directions are ready for 4 of 6 connections. The total travel time is still unknown/).waitFor();
 assert.equal(requests.length,7,'one batch, then exactly six distinct adjacent checks');
 assert.ok(requests.slice(1).every(x=>!x.waypoints&&x.mode==='car'));
 assert.equal(await page.locator('path.ww-route-line-drive').count(),4);
 const missing=page.getByRole('list',{name:'Unverified connections'});
 await missing.getByText('Singapore stop 5 → Singapore stop 6',{exact:true}).waitFor();
 await missing.getByText('Singapore stop 6 → Singapore stop 7',{exact:true}).waitFor();
 await page.getByText(/The missing connections are left blank. Try a confirmed road entrance/).waitFor();
 assert.equal(await missing.getByText('No driving route found',{exact:true}).count(),2);
 assert.equal(await page.getByRole('button',{name:/Show available driving routes|Check remaining driving routes/}).count(),0,'same failure cannot cause another recovery cascade');
 assert.equal(await page.getByText(/min total travel/).count(),0);
});
test('partial batch recovery checks only the one missing connection, preserving other routes',async t=>{
 const {page,requests}=await fixture(t,'batch');
 await page.getByRole('button',{name:'Show route',exact:true}).click();await openRouteDetails(page);
 await page.getByText(/Driving directions are ready for 5 of 6 connections/).waitFor();
 await page.getByRole('button',{name:'Check remaining driving routes',exact:true}).click();await openRouteDetails(page);
 await page.getByText('Route for all 7 stops',{exact:true}).waitFor();
 assert.equal(requests.length,2);
 assert.ok(!requests[1].waypoints);
 assert.ok(Math.abs(requests[1].origin[0]-coords[2][0])<1e-5);
 assert.ok(Math.abs(requests[1].destination[0]-coords[3][0])<1e-5);
 assert.equal(await page.locator('path.ww-route-line-drive').count(),6);
 await page.getByRole('button',{name:'Show route',exact:true}).click();await openRouteDetails(page);
 await page.getByText('Route for all 7 stops',{exact:true}).waitFor();
 assert.equal(requests.length,2,'recent recovered evidence is reused');
});
test('quota denial stops explicit recovery without sending any later legs',async t=>{
 const {page,requests}=await fixture(t,'quota');
 await page.getByRole('button',{name:'Show route',exact:true}).click();await openRouteDetails(page);
 await page.getByRole('button',{name:'Show available driving routes',exact:true}).click();await openRouteDetails(page);
 await page.getByText('Daily routing allowance reached',{exact:true}).waitFor();
 assert.equal(requests.length,2);
 assert.equal(await page.getByRole('button',{name:/Show available driving routes|Check remaining driving routes/}).count(),0);
});
test('generic service outage does not start or offer a billable connection cascade',async t=>{
 const {page,requests}=await fixture(t,'unavailable');
 await page.getByRole('button',{name:'Show route',exact:true}).click();await openRouteDetails(page);
 await page.getByText('No route could be verified for the day',{exact:true}).waitFor();
 assert.equal(requests.length,1);
 assert.equal(await page.getByRole('button',{name:/Show available driving routes|Check remaining driving routes/}).count(),0);
});

test('quota denial during single-gap recovery keeps the five already verified paths',async t=>{
 const {page,requests}=await fixture(t,'partialQuota');
 await page.getByRole('button',{name:'Show route',exact:true}).click();await openRouteDetails(page);
 await page.getByText(/Driving directions are ready for 5 of 6 connections/).waitFor();
 await page.getByRole('button',{name:'Check remaining driving routes',exact:true}).click();await openRouteDetails(page);
 await page.getByText(/Driving directions are ready for 5 of 6 connections/).waitFor();
 assert.equal(requests.length,2);
 assert.equal(await page.locator('path.ww-route-line-drive').count(),5);
 assert.equal(await page.getByText(/min total travel/).count(),0);
 assert.equal(await page.getByRole('button',{name:/Show available driving routes|Check remaining driving routes/}).count(),0);
});
