const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
if(!['127.0.0.1','localhost'].includes(base.hostname))throw Error('Use isolated app server');
for(const width of [320,390,768,834,1024,1440,1920])test('consistent Travel Essentials navigation at '+width,async t=>{
 const b=await chromium.launch();t.after(()=>b.close());const page=await b.newPage({viewport:{width,height:900},reducedMotion:'no-preference'});
 await page.route('**/*',r=>new URL(r.request().url()).origin===base.origin?r.continue():r.abort());
 await page.goto(new URL('/travel-essentials',base).href);const nav=page.getByRole('navigation',{name:'Travel Essentials tools'});await nav.waitFor();
 const read=()=>nav.evaluate(el=>{const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}};return {nav:box(el),header:box(document.querySelector('.ww-nav')),shell:box(el.parentElement),links:[...el.querySelectorAll('a')].map(box),active:[...el.querySelectorAll('[aria-current=page]')].map(a=>a.textContent),scroll:document.documentElement.scrollWidth};});
 let first;
 for(const label of ['Weather','World Clock','Currency','Weather']){
  await nav.getByRole('link',{name:label,exact:true}).click();await nav.getByRole('link',{name:label,exact:true}).waitFor();await page.waitForFunction(label=>document.querySelector('nav[aria-label="Travel Essentials tools"] [aria-current=page]')?.textContent===label,label);
  const g=await read();if(!first)first=g.nav;
  for(const key of ['x','y','w','h'])assert.ok(Math.abs(g.nav[key]-first[key])<2,`${label} ${key}: ${JSON.stringify(g)}`);
  assert.ok(Math.abs(g.nav.y-(g.header.y+g.header.h))<2&&Math.abs(g.nav.x-g.shell.x)<2&&Math.abs(g.nav.w-g.shell.w)<2,JSON.stringify(g));
  assert.ok(g.links.every(x=>Math.abs(x.w-g.nav.w/3)<2&&x.h>=44&&Math.abs(x.y-g.nav.y)<2));assert.deepEqual(g.active,[label]);assert.ok(g.scroll<=width+1);
 }
});
