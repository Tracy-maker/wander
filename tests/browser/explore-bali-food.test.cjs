const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
test('Bali food lists western Bali results and separates verified empty and temporary outage',async t=>{
 const b=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});t.after(()=>b.close());
 for(const width of [390,1280]){
  const page=await b.newPage({viewport:{width,height:850}});
  await page.route('https://tile.openstreetmap.org/**',r=>r.abort());
  let state='found',browserFallback=0;
  await page.route('**/*interpreter*',r=>{browserFallback++;return r.fulfill({status:503,body:'Outage'});});
  await page.route('**/api/discover?**',r=>{
   const q=new URL(r.request().url()).searchParams;
   if(q.get('type')!=='restaurants')return r.fulfill({json:{places:[]}});
   assert.ok(Math.abs(Number(q.get('lat'))+8.327)<.001);
   if(state==='error')return r.fulfill({status:503,json:{message:'Unavailable'}});
   return r.fulfill({json:{places:state==='empty'?[]:[{id:'sparse-food',name:'Sample Pupuan Cafe',latitude:-8.323,longitude:115.037,kind:'cafe',rating:null,source:'OpenStreetMap'}]}});
  });
  await page.goto(base+'/attractions?view=food&destination=Bali%2C+Indonesia&lat=-8.327&lng=115.042');
  await page.getByRole('heading',{name:'Sample Pupuan Cafe'}).waitFor();
  state='empty';
  await page.reload();
  await page.getByText('No matching food listings found nearby.').waitFor();
  assert.ok(await page.getByRole('link',{name:'Check food on Google Maps'}).isVisible());
  const before=browserFallback;
  state='error';
  await page.reload();
  await page.getByText('Nearby places are temporarily unavailable.').waitFor();
  assert.ok(await page.getByRole('button',{name:'Retry search'}).isVisible());
  assert.ok(browserFallback>before);
  await page.close();
 }
});

test('Food dietary choices show only explicitly tagged venues and preserve the mapped result',async t=>{
 if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:880},hasTouch:true,isMobile:true});
 const seen=[];
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.pathname==='/api/discover'){
   seen.push(url.searchParams.get('cuisine'));
   const place=(id,name,diet)=>({id,name,diet,latitude:1.3521,longitude:103.8198,rating:null,kind:'restaurant',source:'OpenStreetMap'});
   return route.fulfill({json:{places:[place('veg','Plant Kitchen',{vegan:'only'}),place('halal','Grill',{halal:'yes'}),place('name','Halal in name only',{})]}});
  }
  return url.origin===new URL(base).origin?route.continue():route.abort();
 });
 await page.goto(base+'/attractions?view=food&destination=Singapore&lat=1.3521&lng=103.8198');
 const list=page.getByRole('region',{name:'Nearby places'});
 await list.getByRole('heading',{name:'Plant Kitchen',exact:true}).waitFor();
 const filter=page.getByLabel('Cuisine',{exact:true});
 await filter.selectOption('halal');
 await list.getByRole('heading',{name:'Grill',exact:true}).waitFor();
 assert.equal(await list.getByText('Listed dietary options: Halal. Confirm with the venue.').count(),1);
 assert.equal(await list.getByRole('heading',{name:'Halal in name only',exact:true}).count(),0);
 await filter.selectOption('vegan');
 await list.getByRole('heading',{name:'Plant Kitchen',exact:true}).waitFor();
 assert.equal(await list.getByRole('heading',{name:'Grill',exact:true}).count(),0);
 assert.ok(await list.getByText(/Listed dietary options: Vegetarian, Vegan/).isVisible());
 assert.deepEqual(seen,['','halal','vegan']);
});
