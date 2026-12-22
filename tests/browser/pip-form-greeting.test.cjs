const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname),'Only test a local instance');
test("Pip's automatic greeting stays off trip forms while its launcher remains available",async t=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await page.clock.install();
 const launcher=page.getByRole('button',{name:'Ask Pip',exact:true});
 const greeting=page.locator('.pip-greeting');
 await page.goto(base+'/');
 await launcher.waitFor();
 await page.clock.runFor(2300);
 await greeting.waitFor();
 for(const fragment of ['#trip-starter','#trip-log','#trip-spending','#trip-budget','#trip-sync']){
  await page.goto(base+'/trip'+fragment);
  await launcher.waitFor();
  await page.clock.runFor(2300);
  assert.equal(await greeting.count(),0,fragment+' must not be obscured by the optional greeting');
 }
 for(const path of ['/currency','/travel-essentials/currency']){
  await page.goto(base+path);await launcher.waitFor();await page.clock.runFor(2300);
  assert.equal(await greeting.count(),0,path+' must not obscure money controls');
 }
 await launcher.click();
 await page.getByRole('complementary',{name:'Pip travel assistant'}).waitFor();
});
