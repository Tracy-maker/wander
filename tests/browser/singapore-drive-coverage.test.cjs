const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');
const singapore=[
 ['Merlion Park',1.28679,103.85452],
 ['Gardens by the Bay',1.28161,103.86358],
 ['National Gallery',1.29026,103.85194],
 ['Orchard MRT',1.30442,103.83222],
 ['Botanic Gardens',1.3138,103.8159],
 ['Central Catchment Nature Reserve',1.351,103.806],
 ['MacRitchie Reservoir entrance',1.3419,103.8313],
];
const published={version:1,regions:[
 {id:'tokyo',modes:['walk','car','transit'],bounds:[35.55,35.79,139.57,139.85]},
 {id:'melbourne',modes:['walk','car','transit'],bounds:[-38,-37.72,144.82,145.11]},
 {id:'perth',modes:['walk','car','transit'],bounds:[-32.43,-31.6,115.61,116.1]},
]};
function encode(points){
 let previous=[0,0],s='';
 for(const point of points){const p=point.map(x=>Math.round(x*1e5));
  for(const [j,n] of p.entries()){
   const delta=n-previous[j];let v=delta<0?~(delta<<1):delta<<1;
   while(v>=0x20){s+=String.fromCharCode((0x20|(v&0x1f))+63);v>>=5;}
   s+=String.fromCharCode(v+63);
  }
  previous=p;
 }
 return s;
}
for(const configured of [false,true])test('Singapore seven-stop drive '+(configured?'shows gaps by leg only when road service is configured':'explains no coverage before sending stops'),async t=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:390,height:844}}),posts=[];
 await p.addInitScript(rows=>{
  const items=rows.map(([name,latitude,longitude],i)=>({id:'sg-'+i,title:name,time:'',estimate:null,place:{id:'sg-'+i,name,latitude,longitude}}));
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'sg-drive-fixture',destination:'Singapore',currency:'SGD',budget:0,startDate:'2027-03-20',days:[{items}]}]));
 },singapore);
 await p.route('**/*',r=>{
  const req=r.request(),u=new URL(req.url());
  if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname!=='/api/route-estimate')return r.continue();
  if(req.method()==='GET')return r.fulfill({json:configured?{...published,regions:[...published.regions,{id:'fixture-world',bounds:null,modes:['car','walk']}]}:published});
  const leg=req.postDataJSON(); posts.push(leg);
  if(leg.destination[1]===103.806)return r.fulfill({json:{status:'no_verified_route',routes:[]}});
  if(leg.origin[1]===103.806)return r.fulfill({status:503});
  return r.fulfill({json:{status:'ok',routes:[{totalSeconds:220,arriveAt:'2027-03-20T09:03:40+08:00',legs:[{mode:'CAR',from:{},to:{},route:null,geometrySource:'street_network',legGeometry:{points:encode([leg.origin,leg.destination])}}]}]}});
 });
 await p.goto(base+'/trip/pip/sg-drive-fixture');
 await p.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Map',exact:true}).click();
 await p.getByRole('button',{name:'Show a route'}).click();
 const estimate=p.getByRole('region',{name:'Travel estimate'});
 await estimate.getByRole('button',{name:'Drive',exact:true}).click();
 await estimate.getByLabel('Stop order').getByText('1 → 2 → 3 → 4 → 5 → 6 → 7').waitFor();
 if(!configured){
  await estimate.getByText('Driving coverage doesn’t include these stops.',{exact:false}).waitFor();
  assert.equal(posts.length,0);
  await estimate.getByText('Directions for individual legs',{exact:true}).click();
  await estimate.getByRole('combobox',{name:'Route stops'}).selectOption('4');
  assert.match(await estimate.getByRole('link',{name:'Open directions in Google Maps'}).getAttribute('href'),/destination=1.351%2C103.806.*travelmode=driving/);
  return;
 }
 await estimate.getByRole('button',{name:'Check whole day',exact:true}).click();
 await estimate.getByText('4 of 6 legs verified.',{exact:false}).waitFor();
 await estimate.getByRole('list',{name:'Unverified connections'}).getByText('The routing service could not confirm a path.',{exact:false}).waitFor();
 await estimate.getByRole('list',{name:'Unverified connections'}).getByText('The routing service did not return a usable answer for this leg.',{exact:false}).waitFor();
 assert.equal(posts.length,6);
 assert.ok(posts.every(x=>x.mode==='car'&&x.date==='2027-03-20'));
 await estimate.getByText('Directions and transfers',{exact:true}).click();
 assert.equal(await estimate.getByRole('link',{name:'Check in Google Maps'}).count(),2);
 assert.equal(await p.locator('path.ww-route-line-drive').count(),4);
});
