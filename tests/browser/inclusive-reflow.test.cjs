const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname),'Only test an isolated local build');

const entryPoints=['/','/maps','/attractions','/events','/weather','/currency','/time','/trip','/trip/pip/preview','/help','/privacy','/maintenance'];
for(const width of [320,1440])test('200% root font: page reflow and keyboard landmarks at '+width,async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
 const context=await b.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500,reducedMotion:'reduce'});
 await context.route('**/*',r=>{
  const url=new URL(r.request().url());
  return url.origin===base.origin&&!url.pathname.startsWith('/api/')?r.continue():r.fulfill({status:503,json:{error:'Offline audit fixture'}});
 });
 const page=await context.newPage();
 for(const path of entryPoints){
  await page.goto(base.origin+path);
  const main=page.getByRole('main');
  await main.getByRole('heading',{level:1}).waitFor();
  assert.equal(await main.count(),1,path+' has a single main landmark');
  await page.addStyleTag({content:'html {font-size:200% !important}'});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path+' fits the page at 200% root font');
 }
});

for(const width of [320,768,1440,1920])test('reference tools share the same restrained title scale at '+width,async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
 const page=await b.newPage({viewport:{width,height:940},reducedMotion:'reduce'});
 await page.route('**/*',r=>{
  const url=new URL(r.request().url());
  return url.origin===base.origin&&!url.pathname.startsWith('/api/')?r.continue():r.fulfill({status:503,json:{error:'Offline audit fixture'}});
 });
 const sizes=[];
 for(const path of ['/events','/weather','/time']){
  await page.goto(base.origin+path);
  const h1=page.getByRole('main').getByRole('heading',{level:1});
  await h1.waitFor();
  sizes.push(await h1.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path+' fits the page');
 }
 assert.ok(sizes.every(size=>size>=24&&size<=37),JSON.stringify(sizes));
 assert.ok(Math.max(...sizes)-Math.min(...sizes)<1);
});
