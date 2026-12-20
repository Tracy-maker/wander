const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
assert.ok(['127.0.0.1','localhost'].includes(new URL(base).hostname));
for(const width of [390,1280])test('Pip draft uses existing route service only after explicit check at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:850}});page.setDefaultTimeout(6000);
 const date='2026-12-17', id='route-preview-test';
 const place=(name,latitude,longitude)=>({id:name.toLowerCase().replace(' ','-'),name,latitude,longitude,city:'Perth, Australia',countryCode:'AU',source:'manual',confirmed:true});
 const plan={name:'Perth draft',departureCity:'Sydney, Australia',destination:'Perth, Australia',startDate:date,budget:100,currency:'AUD',days:[{day:1,items:[
  {id:'a-stop',title:'First stop',category:'Sightseeing',time:'09:00',place:place('First stop',-31.95246,115.85950)},
  {id:'b-stop',title:'Second stop',category:'Sightseeing',time:'11:00',place:place('Second stop',-31.96522,115.83710)},
 ]}]};
 await page.addInitScript(({plan,id})=>localStorage.setItem('wander.pip.review-draft.v1.'+id,JSON.stringify({id,kind:'chat',updated:Date.now(),plan})),{plan,id});
 let posts=0;
 await page.route('**/*',async route=>{
  const request=route.request(), url=new URL(request.url());
  if(url.origin!==new URL(base).origin)return route.abort();
  if(url.pathname==='/api/travel-agent')throw Error('Pip route review must not call the AI');
  if(url.pathname!=='/api/route-estimate')return route.continue();
  if(request.method()==='GET')return route.fulfill({json:{version:1,regions:[{id:'perth',bounds:[-32.43,-31.6,115.61,116.1],modes:['walk','car','transit']}]}});
  posts++;
  const q=request.postDataJSON();
  assert.equal(q.date,date);assert.equal(q.mode,'walk');assert.deepEqual(q.origin,[-31.95246,115.8595]);
  return route.fulfill({json:{status:'no_verified_route',routes:[]}});
 });
 await page.goto(base+'/trip/draft/'+id);
 await page.getByRole('heading',{name:'Review your trip',exact:true}).waitFor();
 await page.getByText('Check travel between draft stops',{exact:true}).click();
 await page.getByLabel('Day to check').selectOption('0');
 await page.getByRole('button',{name:'Show a route'}).click();
 assert.equal(posts,0);
 await page.getByRole('group',{name:'Travel mode'}).getByRole('button',{name:'Walk',exact:true}).click();
 await page.getByRole('button',{name:'Check route',exact:true}).click();
 await page.getByRole('button',{name:'Where to verify',exact:true}).waitFor();
 assert.equal(posts,1);
 const saved=await page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1'));
 assert.ok(!saved||JSON.parse(saved).length===0);
});
