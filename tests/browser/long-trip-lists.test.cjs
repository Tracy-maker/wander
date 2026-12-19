const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));

test('large trip lists keep primary actions ahead and long receipts reachable even at mobile zoom',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const day='2026-12-16';
 const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
 await page.clock.setFixedTime(new Date('2026-12-17T12:00:00Z'));
 page.setDefaultTimeout(6000);
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  return url.origin===base.origin&&!url.pathname.startsWith('/api/')?route.continue():route.fulfill({status:503,json:{}});
 });
 await page.addInitScript(day=>{
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'large-trip',name:'Long city stay',destination:'Melbourne',currency:'AUD',budget:200,startDate:day,source:'manual',days:[{id:'day1',items:[{id:'gallery',title:'Gallery visit',time:'10:00'}]}]}]));
  const many=Array.from({length:24},(_,i)=>i+1);
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',expenses:many.map(i=>({id:'p'+i,name:'Purchase '+i,day,amount:1000,currency:'AUD',category:'Food',itineraryId:'large-trip'})),saved:many.map(i=>({id:'s'+i,name:'Favorite '+i,kind:'attraction',city:{name:'Melbourne',country:'AU'},latitude:-37.81,longitude:144.96}))}));
 },day);
 await page.goto(base.origin+'/trip/pip/large-trip?view=spending');
 const receipts=page.getByRole('region',{name:'Scrollable trip payments'});
 const last=receipts.getByRole('button',{name:'Edit payment Purchase 24',exact:true});
 const link=page.getByRole('link',{name:'Log an expense for this trip'});
 await page.waitForFunction(()=>document.querySelector('[aria-label="Scrollable trip payments"]')?.scrollHeight>500&&document.querySelector('[aria-label="Scrollable trip payments"]')?.clientHeight<500);
 assert.equal(await receipts.locator('li').count(),24);
 assert.ok((await link.boundingBox()).y<(await receipts.boundingBox()).y);
 await last.focus();
 assert.ok(await receipts.evaluate(el=>el.scrollTop>0),'keyboard-focused last receipt remains reachable');
 for(const [width,zoom] of [[1440,200],[390,100],[390,200]]){
  await page.setViewportSize({width,height:900}); await page.evaluate(zoom=>document.documentElement.style.fontSize=zoom+'%',zoom);
  await page.waitForFunction(mobile=>{const el=document.querySelector('[aria-label="Scrollable trip payments"]');
   return mobile?el.scrollHeight>el.clientHeight+10:el.clientHeight>=el.scrollHeight-1;
  },width<851);
  if(width<851){
   await receipts.locator('..').getByText('Scroll to see more').waitFor();
   await receipts.press('End');
   await page.waitForFunction(()=>document.activeElement.scrollTop>0);
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }
 await page.getByRole('link',{name:'My Memories',exact:true}).click();
 const compare=page.getByText('Compare the saved plan with recorded visits',{exact:true});
 const visits=page.getByRole('region',{name:'Recorded visits',exact:true});
 await compare.click();
 assert.ok((await visits.boundingBox()).y<(await compare.boundingBox()).y,'visit summary stays ahead of expanded comparison');
 await page.goto(base.origin+'/trip#trip-favorites');
 const favorite=page.getByRole('heading',{name:'Favorite 24',exact:true});
 await page.getByRole('link',{name:'Plan from Favorites in Melbourne, Australia'}).waitFor();
 assert.equal(await favorite.isVisible(),false);
 await page.getByText('24 saved places in Melbourne',{exact:true}).click();
 await favorite.waitFor();
 await page.getByText('24 saved places in Melbourne',{exact:true}).click();
 const cityFilter=page.getByRole('combobox',{name:'Favorite city'});
 assert.equal(await cityFilter.locator('option').count(),2);
 await cityFilter.selectOption({index:1});
 await favorite.waitFor();
 await page.getByRole('button',{name:'Remove saved Favorite 24',exact:true}).waitFor();
});
