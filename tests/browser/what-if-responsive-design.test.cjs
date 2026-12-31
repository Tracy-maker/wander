const test=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));

test('What If scenario chooser uses two centered desktop rows and preserves usable controls at every agreed width',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:320,height:900},reducedMotion:'reduce'});
 await page.clock.setFixedTime(new Date('2026-12-19T04:00:00Z'));
 await page.route('**/*',r=>{
   const url=new URL(r.request().url());
   return url.origin!==base.origin?r.abort():url.pathname.startsWith('/api/')?r.fulfill({status:503,json:{}}):r.continue();
 });
 await page.addInitScript(()=>{
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'layout',name:'Perth design study',destination:'Perth, Australia',startDate:'2026-12-22',currency:'AUD',budget:120,source:'manual',days:[{id:'d',day:1,items:[{id:'museum',title:'Museum',time:'09:00–10:00',category:'Activity',estimate:10,place:{id:'p',name:'Museum',latitude:-31.95,longitude:115.86}}]}]}]));
  localStorage.setItem('wander.trip.map-city.v1.layout',JSON.stringify({destination:'Perth, Australia',city:{name:'Perth, Australia',country:'AU',lat:-31.95,lng:115.86,zone:'Australia/Perth'}}));
 });
 await page.goto(base.origin+'/trip/pip/layout?view=what-if');
 const chooser=page.getByRole('region',{name:'Choose a scenario'});
 await chooser.getByRole('button',{name:'Skip a stop',exact:true}).waitFor();
 const buttons=chooser.getByRole('button');
 assert.equal(await buttons.count(),6);
 for(const width of [320,375,390,430,768,1024,1280,1440,1920]){
  await page.setViewportSize({width,height:900});
  const layout=await buttons.evaluateAll(rows=>({cols:getComputedStyle(rows[0].parentElement).gridTemplateColumns.split(' ').length,container:rows[0].parentElement.clientWidth,overflow:document.documentElement.scrollWidth>innerWidth+1,boxes:rows.map(b=>({h:b.getBoundingClientRect().height,w:b.getBoundingClientRect().width,scroll:b.scrollWidth,client:b.clientWidth}))}));
  assert.ok(!layout.overflow,'no horizontal overflow at '+width);
  assert.ok(layout.boxes.every(b=>b.h>=44&&b.w>=44&&b.scroll<=b.client+1),'legible, accessible scenario buttons at '+width);
  if(width>=768){assert.equal(layout.cols,3,'three columns create two rows at '+width);assert.ok(layout.container<=850,'centered scenario grid retains its readable width at '+width);}
  if(width<=360)assert.equal(layout.cols,2,'narrow phone keeps two legible columns');
  if(width>360&&width<620)assert.equal(layout.cols,2,'help text fits readable two-column phone layout');
 }
 const skip=chooser.getByRole('button',{name:'Skip a stop',exact:true});
 await skip.focus();
 await page.keyboard.press('Enter');
 const back=page.getByRole('button',{name:'Back to scenarios'});
 await back.waitFor();
 await back.focus();
 await page.keyboard.press('Enter');
 assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'Skip a stop');
});
