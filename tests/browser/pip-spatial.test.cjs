const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
async function setup(browser,options={},disableWebGL=false){
 const page=await browser.newPage(options);
 await page.addInitScript(()=>localStorage.setItem('wanderwhiz.pip.greetings','off'));
 if(disableWebGL)await page.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(name,...args){if(/webgl/.test(name))return null;return original.call(this,name,...args)};});
 await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!==base.origin)return route.abort();if(u.pathname.startsWith('/api/'))return route.fulfill({status:503,json:{}});return route.continue();});
 await page.goto(base.origin);
 return page;
}
test('Pip has genuine WebGL wing motion, then no recurring draws; chat remains accessible',async()=>{
 const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await setup(browser,{viewport:{width:1440,height:900}});
  const launcher=page.getByRole('button',{name:'Ask Pip',exact:true}),canvas=launcher.locator('canvas');
  await canvas.waitFor();
  await page.waitForFunction(()=>Number(document.querySelector('[data-pip-draws]')?.dataset.pipDraws)>2);
  await page.waitForTimeout(1600);
  const count=()=>canvas.evaluate(e=>Number(e.parentElement.dataset.pipDraws));
  const idle=await count();
  await page.waitForTimeout(400);assert.equal(await count(),idle,'no continuous WebGL drawing while idle');
  await launcher.hover();await page.waitForFunction(n=>Number(document.querySelector('[data-pip-draws]')?.dataset.pipDraws)>n,idle);
  await launcher.click();await page.getByRole('complementary',{name:'Pip travel assistant'}).waitFor();assert.equal(await canvas.count(),0,'closed launcher releases its canvas');
 }finally{await browser.close();}
});
for(const mode of ['reduced-motion','unavailable-webgl'])test('Pip preserves the original transparent icon and chat for '+mode,async()=>{
 const browser=await chromium.launch();
 try{
  const page=await setup(browser,{viewport:{width:390,height:844},...(mode==='reduced-motion'?{reducedMotion:'reduce'}:{})},mode==='unavailable-webgl');
  const launcher=page.getByRole('button',{name:'Ask Pip',exact:true});
  await launcher.waitFor();await page.waitForTimeout(1250);
  assert.equal(await launcher.locator('canvas').count(),0);
  assert.equal(await launcher.locator('svg').isVisible(),true);
  assert.equal(await launcher.locator('svg image').getAttribute('href'),'/guide/pip-storybook-blue.webp');
  await launcher.click();await page.getByRole('complementary',{name:'Pip travel assistant'}).waitFor();
 }finally{await browser.close();}
});
