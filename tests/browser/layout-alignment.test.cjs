const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
assert.ok(['127.0.0.1','localhost'].includes(new URL(base).hostname),'Use a local test site');
const mode=process.env.LAYOUT_TEST_BROWSER==='webkit'?'webkit':'chromium';
const engine=mode==='webkit'?webkit:chromium;
const sizes=[[320,750],[375,812],[390,844],[430,932],[768,1024],[820,1180],[834,1194],[1024,768],[1180,820],[1194,834],[1280,900],[1366,1024],[1440,960],[1920,1080]];
const center=(child,parent)=>Math.abs(child.left-parent.left-(parent.right-child.right));
async function layout(page){
 return page.evaluate(()=>{
  const rect=el=>{const {left,right,top,width,height}=el.getBoundingClientRect();return {left,right,top,width,height};};
  const nav=rect(document.querySelector('.ww-nav')),heading=rect(document.querySelector('#trip-account-title'));
  const login=document.querySelector('.ww-account-view form');
  const panel=rect(login.closest('.ww-trip-backup-panel')),form=rect(login);
  const controls=[...login.querySelectorAll('input,button[type=submit]')].map(rect);
  const buttons=[...login.querySelectorAll('.ww-account-form-actions button')].map(rect);
  const columns=[...document.querySelector('.ww-sync-summary').children].map(rect);
  return {nav,heading,panel,form,controls,buttons,columns,align:getComputedStyle(login.querySelector('label')).textAlign,overflow:document.documentElement.scrollWidth-innerWidth};
 });
}
async function check(page,width){
 const o=await layout(page);
 assert.ok(o.overflow<=1, width+'px: document must not overflow horizontally');
 assert.ok(o.form.width<=512.5&&center(o.form,o.panel)<=2, width+'px: centered auth form '+JSON.stringify([o.form,o.panel]));
 assert.notEqual(o.align,'center','Input labels are left/reading aligned');
 assert.ok(o.controls.every(c=>Math.abs(c.width-o.form.width)<=2&&c.height>=43.9),'Fields and submit are equally wide, with 44px touch targets');
 if(width>=768)assert.ok(o.columns.every(c=>Math.abs(c.width-o.columns[0].width)<=1&&Math.abs(c.top-o.columns[0].top)<=1),'Status columns are equal and aligned');
 const group={left:Math.min(...o.buttons.map(c=>c.left)),right:Math.max(...o.buttons.map(c=>c.right))};
 assert.ok(center(group,o.form)<=2,'Auxiliary actions are centered');
 return o;
}
test('centered account variants and sticky headings across phone, iPad and desktop ('+mode+')',{skip:process.env.TEST_TRIP_SYNC!=='true',timeout:180000},async t=>{
 const browser=await engine.launch({headless:true,...(mode==='chromium'&&process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{})});
 t.after(()=>browser.close());
 for(const [width,height] of sizes){
  const page=await browser.newPage({viewport:{width,height},isMobile:width<=1194,hasTouch:width<=1194,reducedMotion:'reduce'});
  await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
  try{
   await page.goto(base+'/trip#trip-sync');
   await page.getByLabel('Email',{exact:true}).waitFor({timeout:8000});
   await page.waitForFunction(()=>document.getElementById('trip-account-title').getBoundingClientRect().top>=document.querySelector('.ww-nav').getBoundingClientRect().bottom-1);
   const before=await check(page,width);
   await page.getByRole('button',{name:'Ask Pip',exact:true}).waitFor();
   assert.equal(await page.locator('.pip-greeting').count(),0,'The optional greeting must not cover authentication controls');
   assert.ok(before.heading.top>=before.nav.height-1,'Deep-linked account heading is below fixed navigation');
   await page.getByRole('button',{name:'Create an account',exact:true}).click();
   await page.locator('input[autocomplete=new-password]').waitFor();
   await check(page,width);
   await page.getByRole('button',{name:'Back',exact:true}).click();
   await page.getByRole('button',{name:'Forgot password?',exact:true}).click();
   await page.getByRole('button',{name:'Send reset email',exact:true}).waitFor();
   await check(page,width);
   await page.getByRole('button',{name:'Back',exact:true}).click();
   await page.getByRole('button',{name:'Sign in',exact:true}).waitFor();
   await page.goto(base+'/trip#trip-starter');
   await page.getByRole('form',{name:'Create a starter itinerary'}).waitFor();
   const starter=await page.locator('#trip-starter').evaluate(el=>{
    const {left,right}=el.getBoundingClientRect(),p=el.parentElement.getBoundingClientRect();
    return {w:right-left,gutters:[left-p.left,p.right-right]};
   });
   assert.ok(starter.w<=672.5&&Math.abs(starter.gutters[0]-starter.gutters[1])<=2,'New trip form is centered without increasing field widths');
  }finally{await page.close();}
 }
});
