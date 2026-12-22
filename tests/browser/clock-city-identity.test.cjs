const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
if(!['localhost','127.0.0.1'].includes(base.hostname)) throw Error('Local test server required.');
const chicago={name:'Springfield',lat:39.78,lng:-89.64,zone:'America/Chicago'};
const newYork={name:'Springfield',lat:42.10,lng:-72.59,zone:'America/New_York'};

for(const width of [320,390,1280]){
 test(`Same-named World Clock favorites select and remove independently at ${width}px`,async()=>{
  const browser=await chromium.launch();
  try{
   const page=await browser.newPage({viewport:{width,height:850},hasTouch:width<500,isMobile:width<500});
   await page.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return type.startsWith('webgl')?null:original.call(this,type,...args);};});
   await page.clock.setFixedTime(new Date('2026-12-13T04:00:00Z'));
   await page.addInitScript(cities=>{
    if(!localStorage.getItem('wanderwhiz.clock.preferences.v1')){
     localStorage.setItem('wanderwhiz.clock.preferences.v1',JSON.stringify({home:null,favorites:cities}));
    }
   },[chicago,newYork]);
   await page.route('**/*',route=>new URL(route.request().url()).origin===base.origin?route.continue():route.abort());
   await page.goto(new URL('/time',base).href);
   const board=page.getByRole('region',{name:'My city clocks'});
   const west=board.getByRole('button',{name:'Springfield, America/Chicago',exact:true});
   const east=board.getByRole('button',{name:'Springfield, America/New York',exact:true});
   const map=page.getByRole('group',{name:/World map with approximate daylight/});
   const westMarker=map.getByRole('button',{name:/Springfield, America\/Chicago 22:00/});
   const eastMarker=map.getByRole('button',{name:/Springfield, America\/New York 23:00/});
   const spotlight=page.locator('.ww-city-spotlight');

   await east.waitFor({timeout:5000});
   if(width<500) await east.tap();
   else await east.press('Enter');
   assert.match(await spotlight.innerText(),/America\/New York[\s\S]*23:00:00[\s\S]*GMT-5/);
   assert.equal(await east.getAttribute('aria-pressed'),'true');
   assert.equal(await west.getAttribute('aria-pressed'),'false');
   assert.equal(await eastMarker.getAttribute('aria-pressed'),'true');
   assert.equal(await westMarker.getAttribute('aria-pressed'),'false');

   await westMarker.press('Space');
   assert.match(await spotlight.innerText(),/America\/Chicago[\s\S]*22:00:00[\s\S]*GMT-6/);
   assert.equal(await west.getAttribute('aria-pressed'),'true');
   assert.equal(await east.getAttribute('aria-pressed'),'false');
   assert.equal(await westMarker.getAttribute('aria-pressed'),'true');
   assert.equal(await eastMarker.getAttribute('aria-pressed'),'false');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));

   await board.getByRole('button',{name:'Remove Springfield, America/New York',exact:true}).click();
   const remaining=board.getByRole('button',{name:'Springfield',exact:true});
   await remaining.waitFor();
   assert.equal(await remaining.getAttribute('aria-pressed'),'true');
   assert.equal(await board.getByLabel('Find a clock city').evaluate(el=>el===document.activeElement),true);
   assert.match(await spotlight.innerText(),/22:00:00[\s\S]*GMT-6/);
   await page.reload();
   await remaining.waitFor();
   assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.clock.preferences.v1')).favorites.map(c=>c.zone)),['America/Chicago']);
  }finally{await browser.close();}
 });
}
