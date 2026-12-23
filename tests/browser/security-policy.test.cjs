const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const config=require('../../vercel.json');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname),'isolated local browser only');
const headers=Object.fromEntries(config.headers.find(r=>r.source==='/(.*)').headers.map(h=>[h.key,h.value]));
for(const width of [390,1440])test(`staged CSP and enforced framing boundary preserve travel pages ${width}`,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
 await page.addInitScript(()=>{window.cspEvidence=[];document.addEventListener('securitypolicyviolation',e=>window.cspEvidence.push({directive:e.effectiveDirective,disposition:e.disposition}));});
 // Replay the actual deploy configuration on the loopback response. No external
 // API or image is called and no production CSP is modified by this test.
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin!==base.origin)return route.abort();
  if(u.pathname.startsWith('/api/'))return route.fulfill({status:503,json:{message:'Security fixture only'}});
  if(route.request().resourceType()==='document'){
   const response=await route.fetch({timeout:10000});
   return route.fulfill({response,headers:{...response.headers(),...headers}});
  }
  return route.continue();
 });
 for(const path of ['/','/attractions','/events','/weather','/time','/currency','/trip','/privacy','/help']){
  await page.goto(new URL(path,base).href);
  await page.locator('main:not([data-ww-route-loading]) h1').first().waitFor();
  assert.equal(await page.getByRole('button',{name:'Ask Pip',exact:true}).count(),1,path);
  const violations=await page.evaluate(()=>window.cspEvidence);
  assert.equal(violations.filter(v=>v.disposition==='enforce').length,0,path+': '+JSON.stringify(violations));
  assert.ok(await page.locator('main').first().isVisible(),path);
 }
 // A separate local framing document receives no CSP of its own; the protected
 // child page must not be rendered even by a same-origin ancestor.
 await page.route('**/__security-frame-fixture',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><iframe src="/"></iframe>'}));
 await page.goto(new URL('/__security-frame-fixture',base).href);
 await page.waitForFunction(()=>document.querySelector('iframe').contentDocument===null);
 assert.equal(await page.frameLocator('iframe').locator('main').count(),0);
});
