const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const {firebaseVisual}=require('./fixtures/firebase-visual.cjs');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
const city={name:'Melbourne, Australia',country:'AU',zone:'Australia/Melbourne',lat:-37.8136,lng:144.9631};
const day='2026-12-23';
async function open(t,width,zoom,height=900){
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height},hasTouch:width<500,isMobile:width<500,reducedMotion:'reduce',timezoneId:city.zone});
 await page.clock.setFixedTime(new Date(day+'T02:00:00Z'));
 await page.addInitScript(city=>{localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({primary:city,manual:true}));const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return type.startsWith('webgl')?null:original.call(this,type,...args)}},city);
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.pathname==='/api/events')return r.fulfill({json:{events:[{id:'fixture',title:'Gallery exhibition fixture',start:day,end:day,cost:'free',category:'Exhibition',venue:'Museum',source:'Fixture calendar'}],sources:['Fixture calendar']}});if(u.pathname.startsWith('/api/'))return r.fulfill({status:503,json:{message:'Fixture only'}});return firebaseVisual(r)||(u.origin===base.origin?r.continue():r.abort())});
 const go=async path=>{await page.goto(new URL(path,base).href);await page.locator('main:not([data-ww-route-loading]) h1').first().waitFor();if(zoom===200)await page.addStyleTag({content:'html{font-size:200%!important}'});};
 return {page,go};
}
async function splitWords(locator){return locator.evaluate(el=>{const bad=[],walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);while(walker.nextNode()){const n=walker.currentNode;for(const m of (n.textContent||'').matchAll(/\b[\w’-]+\b/g)){const range=document.createRange();range.setStart(n,m.index);range.setEnd(n,m.index+m[0].length);if(range.getClientRects().length>1)bad.push(m[0]);}}return bad});}
for(const [width,zoom] of [[320,200],[390,100],[1440,100]])test(`readable shared tool tabs, Agenda, maintenance and restore at ${width}/${zoom}`,async t=>{
 const {page,go}=await open(t,width,zoom);
 await go('/weather');
 const nav=page.getByRole('navigation',{name:'Travel Essentials tools'});
 for(const label of ['Weather','World Clock','Currency']){
  const link=nav.getByRole('link',{name:label,exact:true});await link.click();await page.waitForFunction(label=>document.querySelector('nav[aria-label="Travel Essentials tools"] [aria-current=page]')?.textContent===label,label);
  const all=await nav.getByRole('link').all();const boxes=await Promise.all(all.map(a=>a.boundingBox()));
  for(const a of all)assert.deepEqual(await splitWords(a),[],'whole tab label');
  assert.ok(boxes.every(b=>b&&b.height>=44&&b.x>=0&&b.x+b.width<=width+1));
  if(zoom===200)assert.ok(boxes[0].y<boxes[1].y&&boxes[1].y<boxes[2].y,'enlarged tabs reflow rather than split');
  else assert.ok(boxes.every(b=>Math.abs(b.y-boxes[0].y)<1&&Math.abs(b.width-boxes[0].width)<1),'normal tabs retain equal side-by-side layout');
 }
 await go('/events');const month=page.locator('.ww-agenda-daybook h3');await month.waitFor();assert.equal(await month.innerText(),'December');assert.deepEqual(await splitWords(month),[]);
 await go('/maintenance');const title=page.getByRole('heading',{name:'WanderWhiz maintenance'});assert.deepEqual(await splitWords(title),[]);
 const notice=page.locator('.ww-service-notice[data-service-state=maintenance]');const [art,copy]=await Promise.all([notice.locator('.ww-service-crew').boundingBox(),notice.locator('.ww-service-body').boundingBox()]);assert.ok(art&&copy);assert.deepEqual(await splitWords(notice),[]);if(zoom===200)assert.ok(copy.y>=art.y+art.height,'art stacks above the notice at large text');
 await go('/privacy');await page.getByText('Restore a device copy',{exact:true}).click();const file=page.getByLabel('Choose a WanderWhiz device copy',{exact:true});await file.waitFor();const name='WanderWhiz-private-device-copy-long-test-filename-2026-12-23.json';await file.setInputFiles({name,mimeType:'application/json',buffer:Buffer.from('{}')});const filename=page.getByText('Selected file: '+name,{exact:true});await filename.waitFor();assert.ok(await filename.evaluate(el=>el.scrollWidth<=el.clientWidth+1));assert.ok(await file.evaluate(el=>el.getBoundingClientRect().height>=44));
 assert.equal(await page.getByRole('button',{name:'Confirm local restore',exact:true}).count(),0,'invalid fixture file cannot suddenly enable restore');
});
for(const [width,zoom] of [[320,200],[390,100],[1440,100]])test(`Pip targets, safe navigation and retained chat at ${width}/${zoom}`,async t=>{
 const {page,go}=await open(t,width,zoom,width===320?650:900);await go('/');
 const launcher=page.getByRole('button',{name:'Ask Pip',exact:true});await launcher.click();const panel=page.getByRole('complementary',{name:'Pip travel assistant'});await panel.waitFor();
 const box=await panel.boundingBox();assert.ok(box&&box.x>=0&&box.y>=0&&box.x+box.width<=width+1&&box.y+box.height<=page.viewportSize().height+1);
 const close=panel.getByRole('button',{name:'Minimise Pip'});assert.ok((await close.boundingBox()).height>=44);const shortcuts=panel.getByRole('navigation',{name:'Pip shortcuts'});for(const link of await shortcuts.getByRole('link').all()){assert.deepEqual(await splitWords(link),[]);assert.ok((await link.boundingBox()).height>=44);}
 const textbox=panel.getByRole('textbox',{name:'Ask Pip'});await textbox.fill('Hello');await panel.getByRole('button',{name:'Send',exact:true}).click();await panel.getByText(/You: Hello/i).waitFor();
 await shortcuts.getByRole('link',{name:'Explore'}).click();await page.waitForURL('**/attractions');
 if(width<760){await panel.waitFor({state:'hidden'});await page.getByRole('button',{name:'Ask Pip',exact:true}).click();await panel.waitFor();}
 await panel.getByText(/You: Hello/i).waitFor();await close.click();await panel.waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
});

for(const [width,zoom] of [[320,200],[390,200],[1920,100]])test(`known Explore, Guide, Currency and Clock labels remain readable at ${width}/${zoom}`,async t=>{
 const {page,go}=await open(t,width,zoom);
 const readable=async selector=>{
  const controls=page.locator(selector);assert.ok(await controls.count(),selector);
  for(const control of await controls.all()){
   assert.deepEqual(await splitWords(control),[],selector+' keeps ordinary words together');
   assert.ok(await control.evaluate(el=>el.scrollWidth<=el.clientWidth+1),selector+' does not clip its label');
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page has no horizontal scroll');
 };
 await go('/attractions');await readable('.ww-explore-options button');
 if(width===320&&zoom===200){
  const fallback=await page.addStyleTag({content:'.ww-page{font-family:DejaVu Sans,sans-serif!important}'});
  await readable('.ww-explore-options button');await fallback.evaluate(el=>el.remove());
 }
 await go('/help');await readable('.ww-journey-stops button');
 await go('/currency');await readable('.ww-currency-trigger');
 await go('/time');await readable('.ww-solar-readout h2,.ww-city-name,.ww-clock-location');
});

test('a failed decorative guide cover cannot put the shared artwork status over its title',async t=>{
 const {page,go}=await open(t,320,200);
 await page.route('**/guide/user-guide/trip*.webp',r=>r.abort());
 await go('/help');
 const cover=page.locator('.ww-guide-cover .ww-home-hero-art');await page.waitForFunction(()=>document.querySelector('.ww-guide-cover .ww-home-hero-art')?.getAttribute('data-artwork-unavailable')==='true');
 assert.equal(await cover.evaluate(el=>getComputedStyle(el).visibility),'hidden');
 assert.equal(await cover.getAttribute('alt'),'');
 assert.ok(await page.getByRole('heading',{name:'User Guide',exact:true}).isVisible());
});
