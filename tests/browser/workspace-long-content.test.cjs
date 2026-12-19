const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));

test('full My Plan and expanded Memories keep long titles within their content at 100% and 200%',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const day='2027-01-12',title='Bröadway'+'Museum'.repeat(10);
 for(const width of [320,390,768,1024,1440,1920]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   return url.origin===base.origin&&!url.pathname.startsWith('/api/')?route.continue():route.fulfill({status:503,json:{}});
  });
  await page.addInitScript(({day,title})=>localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{
   id:'wide-label',name:'Trip with long stop names',destination:'Melbourne',currency:'AUD',budget:200,startDate:day,source:'manual',
   days:[{id:'d1',day:1,items:Array.from({length:20},(_,i)=>({id:'stop-'+i,title,time:'10:00',category:'Museum'}))}]
  }])),{day,title});
  await page.goto(base.origin+'/trip/pip/wide-label?date='+day+'&view=plan');
  const plan=page.getByRole('region',{name:'Itinerary',exact:true});
  page.setDefaultTimeout(5000);
  const secondary=plan.getByRole('complementary',{name:'Overlapping times'});
  await secondary.getByText(title,{exact:false}).first().waitFor();
  for(const scale of [100,200]){
   await page.evaluate(v=>document.documentElement.style.fontSize=v+'%',scale);
   assert.ok(await secondary.evaluate(el=>el.scrollWidth<=el.clientWidth+1),width+' My Plan secondary details '+scale+'%');
   assert.ok(await page.evaluate(()=>document.scrollingElement.scrollWidth<=innerWidth+1),width+' whole My Plan '+scale+'%');
  }
  await page.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'My Memories'}).click();
  const summary=page.getByText('Compare the saved plan with recorded visits',{exact:true});
  await summary.click();
  const rows=summary.locator('..').getByText(title,{exact:true});
  assert.equal(await rows.count(),20);
  for(const scale of [100,200]){
   await page.evaluate(v=>document.documentElement.style.fontSize=v+'%',scale);
   assert.ok(await rows.first().evaluate(el=>{
    const card=el.closest('details').getBoundingClientRect(),range=new Range();
    range.selectNodeContents(el);
    return [...range.getClientRects()].every(r=>r.right<=card.right+1);
   }),width+' Memories stop title '+scale+'%');
  }
  await page.close();
 }
});
