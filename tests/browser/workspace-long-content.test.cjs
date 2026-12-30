const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));

test('full My Itinerary and expanded Memories keep long titles within their content at 100% and 200%',async t=>{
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
   assert.ok(await secondary.evaluate(el=>el.scrollWidth<=el.clientWidth+1),width+' My Itinerary secondary details '+scale+'%');
   assert.ok(await page.evaluate(()=>document.scrollingElement.scrollWidth<=innerWidth+1),width+' whole My Itinerary '+scale+'%');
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

test('Memories keeps many days and stops browseable with local scrolling on phone and desktop',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 for(const width of [390,1440]){
  const page=await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce'});
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   return url.origin===base.origin&&!url.pathname.startsWith('/api/')?route.continue():route.fulfill({status:503,json:{}});
  });
  await page.addInitScript(()=>{
   localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{
    id:'memories-long',name:'Long Tokyo trip',destination:'Tokyo, Japan',currency:'AUD',budget:200,startDate:'2026-12-16',source:'manual',
    days:Array.from({length:15},(_,d)=>({id:'day'+d,day:d+1,items:Array.from({length:18},(_,i)=>({id:d+'-'+i,title:'Day '+(d+1)+' · Stop '+(i+1),time:'10:30',category:'Museum'}))}))
   }]));
  });
  await page.goto(base.origin+'/trip/pip/memories-long?view=memories');
  const comparison=page.getByText('Compare the saved plan with recorded visits',{exact:true});
  const list=page.getByRole('region',{name:'Planned versus visited list'});
  assert.equal(await list.isVisible(),false);
  await comparison.click();
  const picker=page.getByRole('combobox',{name:'Memory date'});
  assert.equal(await picker.locator('option').count(),15);
  assert.equal(await list.locator('li').count(),18);
  await list.locator('..').getByText('Scroll to see more').waitFor();
  assert.ok(await list.evaluate(el=>el.scrollHeight>el.clientHeight+50&&el.clientHeight<400));
  assert.equal(await list.evaluate(el=>{
   const bottom=el.getBoundingClientRect().bottom;
   return [...el.querySelectorAll('li')].filter(row=>row.getBoundingClientRect().bottom<=bottom+1).length;
  }),width<851?4:5,'only the requested initial rows fit before scrolling');
  await list.press('End');
  await page.waitForFunction(()=>document.activeElement.scrollTop>0);
  await picker.selectOption('2026-12-30');
  await list.getByText('Day 15 · Stop 18',{exact:true}).waitFor();
  assert.equal(await list.getByText('Day 1 · Stop 1',{exact:true}).count(),0);
  assert.equal(await list.evaluate(el=>el.scrollTop),0);
  await list.press('End');
  await page.waitForFunction(()=>document.activeElement.scrollTop>0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.close();
 }
});
