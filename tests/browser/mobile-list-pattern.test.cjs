const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));

const day='2026-12-22';
async function fixture(browser,width){
 const page=await browser.newPage({viewport:{width,height:844},isMobile:width<851,hasTouch:width<851,reducedMotion:'reduce',timezoneId:'Australia/Melbourne'});
 page.setDefaultTimeout(15000);
 page.setDefaultNavigationTimeout(25000);
 await page.clock.setFixedTime(new Date('2026-12-22T02:00:00Z'));
 await page.addInitScript(({day})=>{
  const destination='Melbourne, Australia';
  const items=Array.from({length:9},(_,i)=>({id:'stop-'+i,title:'Fixture stop '+(i+1),time:`${i+8}:00`,category:'Indoor'}));
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify(Array.from({length:8},(_,i)=>({
   id:'mobile-'+i,name:'Fixture trip '+i,destination,startDate:day,currency:'AUD',budget:100,source:'manual',days:[{id:'d1',day:1,items:i?[]:items}]
  }))));
  localStorage.setItem('wander.trip.map-city.v1.mobile-0',JSON.stringify({destination,city:{name:destination,country:'AU',lat:-37.81,lng:144.96,zone:'Australia/Melbourne'}}));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',expenses:Array.from({length:9},(_,i)=>({id:'m-'+i,name:'Fixture expense '+i,amount:500+i,currency:'AUD',day,category:'Food'}))}));
 },{day});
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==base.origin)return route.abort();
  if(url.pathname==='/api/discover')return route.fulfill({json:{source:'fixture',places:Array.from({length:10},(_,i)=>({
   id:'m-'+i,name:'Fixture venue '+i,address:'Test Street',latitude:-37.811-i*.001,longitude:144.96,category:'attraction',kind:'museum'
  }))}});
  return url.pathname.startsWith('/api/')?route.fulfill({status:503,json:{}}):route.continue();
 });
 return page;
}
async function verifyPanel(page,name,count){
 const area=page.getByRole('region',{name,exact:true});
 await area.locator('[data-scroll-item]').nth(count-1).waitFor({state:'attached'});
 await area.locator('..').getByText('Scroll to see more').waitFor();
 const geometry=await area.evaluate(el=>({total:el.scrollHeight,window:el.clientHeight,tab:el.tabIndex}));
 assert.ok(geometry.total>geometry.window+20,JSON.stringify({name,...geometry}));
 assert.equal(geometry.tab,0);
 await area.press('End');
 await page.waitForFunction(()=>document.activeElement.scrollTop>0);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 return area;
}
for(const width of [320,390])test('place, itinerary and expense lists scroll on '+width+'px phones',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await fixture(browser,width);
 await page.goto(base.origin+'/attractions?destination=Melbourne%2C+Australia&lat=-37.81&lng=144.96',{waitUntil:'domcontentloaded'});
 await verifyPanel(page,'Place result cards',10);
 await page.goto(base.origin+'/maps',{waitUntil:'domcontentloaded'});
 await page.getByLabel('City or coordinates',{exact:true}).fill('-37.81, 144.96');
 await page.getByRole('button',{name:'Search',exact:true}).click();
 await verifyPanel(page,'Place result cards',10);
 await page.goto(base.origin+'/trip',{waitUntil:'domcontentloaded'});
 await verifyPanel(page,'Saved trips list',8);
 await page.goto(base.origin+'/trip/pip/mobile-0',{waitUntil:'domcontentloaded'});
 const dayList=page.getByRole('region',{name:'Schedule'});
 await dayList.locator('[data-scroll-item]').nth(8).waitFor({state:'attached'});
 assert.equal(await dayList.locator('[data-scroll-item]').count(),9);
 await dayList.getByRole('heading',{name:'Fixture stop 9',exact:true}).scrollIntoViewIfNeeded();
 await page.goto(base.origin+'/trip?spendingDate='+day+'#trip-spending',{waitUntil:'domcontentloaded'});
 const ledger=await verifyPanel(page,'Expense records',9);
 if(width===390){
  await ledger.press('Home');
  await ledger.scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>document.activeElement.scrollTop===0);
  const box=await ledger.boundingBox(),client=await page.context().newCDPSession(page);
  const x=box.x+box.width/2,y=Math.min(700,box.y+box.height-12);
  await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  for(let step=1;step<=8;step++)await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-step*16}]});
  await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await page.waitForFunction(()=>document.activeElement.scrollTop>0);
 }
});
test('all mobile routes load at 390px including empty and not-found views',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await fixture(browser,390);
 for(const path of ['/','/weather','/currency','/maps','/attractions','/time','/events','/trip','/trip/draft/missing','/trip/pip/mobile-0','/trip/pip/mobile-0?view=what-if','/help','/privacy','/maintenance','/not-found-for-test']){
  await page.goto(base.origin+path,{waitUntil:'domcontentloaded'});
  await page.locator('main').first().waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path);
 }
});
