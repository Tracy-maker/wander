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
