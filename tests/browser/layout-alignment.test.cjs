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

// Native month controls can retain an intrinsic minimum inside a grid on WebKit.
// Measure the actual input, not merely its label or the document overflow.
test('Agenda months remain separate and tappable on phone, tablet and desktop ('+mode+')',{timeout:120000},async t=>{
 const browser=await engine.launch({headless:true,...(mode==='chromium'&&process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{})});
 t.after(()=>browser.close());
 for(const width of [320,375,390,430,834,851,1440]){
  const page=await browser.newPage({viewport:{width,height:844},isMobile:width<=834,hasTouch:width<=834,locale:'en-AU',timezoneId:'Australia/Melbourne'});
  await page.clock.setFixedTime(new Date('2027-04-25T02:00:00Z'));
  await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(_ok,err){err({code:1});}}}));
  await page.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==new URL(base).origin)return r.abort();
   if(u.pathname==='/api/events')return r.fulfill({json:{events:[],sources:['Fixture']}});
   if(u.pathname.startsWith('/api/'))return r.fulfill({json:{cities:[],places:[]}});
   return r.continue();
  });
  try{
   await page.goto(base+'/events');
   await page.getByLabel('Find event city').fill('Melbourne');
   await page.getByRole('button',{name:'Find city',exact:true}).click();
   await page.getByRole('button',{name:'Set travel city',exact:true}).click();
   const calendar=page.getByRole('region',{name:'Travel city monthly events calendar'});
   const previous=calendar.getByRole('button',{name:'Previous event month'}),next=calendar.getByRole('button',{name:'Next event month'});
   const input=calendar.getByLabel('Event month',{exact:true});
   await input.waitFor();
   await input.fill('2027-04');await calendar.getByRole('heading',{name:/April 2027$/}).waitFor();
   const geometry=()=>calendar.locator('.ww-event-month-jump').evaluate(el=>{
    const box=e=>{const {left,right,top,bottom,width,height}=e.getBoundingClientRect();return {left,right,top,bottom,width,height};};
    const [p,l,n]=el.children,i=l.querySelector('input');return {parent:box(el),previous:box(p),label:box(l),input:box(i),next:box(n),overflow:document.documentElement.scrollWidth-innerWidth};
   });
   const check=async()=>{
    const {parent,previous,label,input,next,overflow}=await geometry();
    assert.ok(previous.right+4<=input.left&&input.right+4<=next.left,width+' '+mode+': month selector overlaps arrows '+JSON.stringify({previous,input,next}));
    assert.ok(input.left>=label.left-1&&input.right<=label.right+1&&previous.left>=parent.left-1&&next.right<=parent.right+1,width+': native month field escapes its track');
    assert.ok([previous,input,next].every(r=>r.height>=43.9)&&previous.width>=43.9&&next.width>=43.9,width+': 44px targets');
    assert.ok(overflow<=1,width+': document overflow');
   };
   await check();
   await next.click();await calendar.getByRole('heading',{name:/May 2027$/}).waitFor();await check();
   await previous.click();await calendar.getByRole('heading',{name:/April 2027$/}).waitFor();
   await input.fill('2027-12');await calendar.getByRole('heading',{name:/December 2027$/}).waitFor();await check();
   await calendar.getByRole('button',{name:'Back to today'}).click();assert.equal(await input.inputValue(),'2027-04');
   if(width===390&&process.env.AGENDA_MONTH_SHOT)await calendar.locator('.ww-calendar-controls').screenshot({path:process.env.AGENDA_MONTH_SHOT});
  }finally{await page.close();}
 }
});
