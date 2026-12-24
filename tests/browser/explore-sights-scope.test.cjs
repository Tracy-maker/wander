const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');
const tile=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+AULsAAAAASUVORK5CYII=','base64');

for(const {city,lat,lng,width} of [{city:'Tokyo, Japan',lat:35.6762,lng:139.6503,width:1280},{city:'Melbourne, Australia',lat:-37.8136,lng:144.9631,width:390}]){
 test('sights search belongs to the destination, not the map viewport: '+city,async t=>{
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width,height:850}});
  const calls=[];
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.hostname==='tile.openstreetmap.org')return route.fulfill({body:tile,contentType:'image/png'});
   if(url.origin!==base)return route.abort();
   if(url.pathname==='/api/discover'){
    const request={radius:Number(url.searchParams.get('radius')),lat:Number(url.searchParams.get('lat')),lng:Number(url.searchParams.get('lng')),city:url.searchParams.get('city')};
    calls.push(request);
    const near={id:'near',name:'Local Historic Garden',latitude:lat+.001,longitude:lng,kind:'garden',source:'Fixture'};
    const far={id:'far',name:'Mountain Viewpoint',latitude:lat+.23,longitude:lng,kind:'viewpoint',source:'Fixture'};
    return route.fulfill({json:{places:request.radius>=40?[near,far]:[near]}});
   }
   return route.continue();
  });
  await page.goto(base+'/attractions?'+new URLSearchParams({destination:city,lat,lng}));
  const wide=page.getByRole('button',{name:'City & surrounds',exact:true});
  const near=page.getByRole('button',{name:'Near map center',exact:true});
  const far=page.getByRole('heading',{name:'Mountain Viewpoint',exact:true});
  await far.waitFor();
  assert.equal(await wide.getAttribute('aria-pressed'),'true');
  assert.deepEqual(calls.at(-1),{radius:50,lat,lng,city:city.split(',')[0]});
  assert.ok(await page.getByText(/within 50 km of the selected city center/).isVisible());

  await page.getByRole('button',{name:'Move map',exact:true}).click();
  const canvas=page.locator('.ww-map-canvas');
  await canvas.scrollIntoViewIfNeeded();
  const b=await canvas.boundingBox();
  assert.ok(b);
  const x=b.x+b.width*.4,y=b.y+b.height*.55;
  const beforeDrag=calls.length;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+Math.min(105,b.width*.28),y+45,{steps:10});await page.mouse.up();
  const scoped=page.getByRole('button',{name:'Search this area',exact:true});
  await scoped.waitFor();
  assert.equal(calls.length,beforeDrag,'drag alone does not make a new request');
  assert.ok(await far.isVisible(),'wider results survive map movement');
  await scoped.click();
  await far.waitFor({state:'hidden'});
  await page.getByRole('heading',{name:'Local Historic Garden',exact:true}).waitFor();
  assert.equal(await near.getAttribute('aria-pressed'),'true');
  assert.equal(calls.at(-1).radius,10);
  assert.notEqual(calls.at(-1).lng,lng);

  await wide.click();
  await far.waitFor();
  assert.deepEqual(calls.at(-1),{radius:50,lat,lng,city:city.split(',')[0]},'city mode restores the original destination, not the dragged map');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false);
 });
}


test('Wide discovery outage labels the smaller map fallback and drops out-of-radius records',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1280,height:880}});
 const point={lat:48.8566,lng:2.3522};
 let discoveryCalls=0,fallbackCalls=0;
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.pathname==='/api/discover'){discoveryCalls++;assert.equal(url.searchParams.get('radius'),'50');return route.fulfill({status:503,json:{message:'Unavailable'}});}
  if(url.hostname==='overpass.private.coffee'){fallbackCalls++;return route.fulfill({json:{elements:[{type:'node',id:1,lat:point.lat,lon:point.lng,tags:{name:'Mapped museum',tourism:'museum'}},{type:'node',id:2,lat:50,lon:2.3522,tags:{name:'Wrong distant museum',tourism:'museum'}}]}});}
  return url.origin===new URL(base).origin?route.continue():route.abort();
 });
 await page.goto(base+'/attractions?destination=Paris&lat=48.8566&lng=2.3522');
 const list=page.getByRole('region',{name:'Nearby places'});
 await list.getByRole('heading',{name:'Mapped museum',exact:true}).waitFor();
 await list.getByText('Limited map results.',{exact:true}).waitFor();
 assert.equal(await list.getByRole('heading',{name:'Wrong distant museum',exact:true}).count(),0);
 assert.equal(await page.getByText('Showing a limited map-area search near the last search point.',{exact:true}).count(),1);
 assert.equal(discoveryCalls,1);assert.equal(fallbackCalls,1);
});
