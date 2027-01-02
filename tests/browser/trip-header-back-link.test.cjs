const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
const tile=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+AULsAAAAASUVORK5CYII=','base64');
for(const width of [390,768,1280,1440])test('All trips has breathing space above the trip heading across all five tools and Overview at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width,height:900},isMobile:width===390,hasTouch:width<=768,reducedMotion:'reduce'});
 p.setDefaultTimeout(10000);
 const calls=[];
 await p.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!==base.origin)return u.hostname==='tile.openstreetmap.org'?r.fulfill({contentType:'image/png',body:tile}):r.abort();
  if(!u.pathname.startsWith('/api/'))return r.continue();
  calls.push(u.pathname);return r.fulfill({status:503,json:{}});
 });
 await p.addInitScript(()=>{
  const key='wander.pip.itineraries.v1';if(localStorage.getItem(key))return;
  const city={name:'Osaka, Japan',country:'JP',lat:34.6937,lng:135.5023,zone:'Asia/Tokyo'};
  const startDate=new Date(Date.now()+40*86400000).toISOString().slice(0,10);
  const places=['Namba','Dotonbori','Osaka Castle','Shinsaibashi','Kuromon Market','Nakazakicho','Tenjinbashi','Umeda','Nakanoshima'];
  const items=places.map((title,i)=>({id:'s'+i,title,time:i===3?'':(9+i)+':00',category:'Sightseeing',estimate:null,place:{id:'local-'+i,name:title,latitude:city.lat+i*.0004,longitude:city.lng+i*.0003}}));
  localStorage.setItem(key,JSON.stringify([{id:'header-fixture',name:'Osaka adventure',destination:city.name,destinationCity:city,source:'manual',currency:'JPY',budget:0,startDate,accommodation:'',transport:'Walk',days:[{id:'day1',day:1,items},...Array.from({length:6},(_,i)=>({id:'day'+(i+2),day:i+2,items:[]}))]}]));
 });
 const raw=()=>p.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1'));
 const nav=p.getByRole('navigation',{name:'Plan navigation',exact:true});
 const link=nav.getByRole('link',{name:'All trips',exact:true});
 const overview=nav.getByRole('link',{name:'Overview',exact:true});
 const pip=nav.getByRole('button',{name:'Ask Pip',exact:true});
 const title=p.getByRole('heading',{name:'Osaka adventure',exact:true,level:1});
 const tabs=p.getByRole('navigation',{name:'Trip workspace',exact:true});
 const check=async()=>{
  await title.waitFor();await link.waitFor();await p.evaluate(()=>scrollTo(0,0));
  const [a,b,c,d,n,site]=await Promise.all([link.boundingBox(),title.boundingBox(),overview.boundingBox(),pip.boundingBox(),nav.boundingBox(),p.locator('.ww-nav').boundingBox()]);
  const gap=n.y-(site.y+site.height),expected=width<=390?16:width===768?24:32;
  assert.ok(Math.abs(gap-expected)<=1,'actual header gap at '+width+' is '+gap+'px; expected '+expected+'px');
  assert.ok(Math.abs(a.x-b.x)<=2,'back link left edge aligns with trip title');
  assert.ok(a.y+a.height<=b.y+1,'back link is visibly above title');
  assert.ok(c.x>a.x+a.width&&d.x>=c.x+c.width-1,'other actions stay at right');
  assert.ok(Math.abs(n.x+n.width-d.x-d.width)<=2,'Ask Pip aligns at right boundary');
  assert.ok(Math.abs(a.y+a.height/2-c.y-c.height/2)<=2,'navigation actions share a row');
  assert.equal(await tabs.getByRole('link').count(),5);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 };
 await p.goto(base.origin+'/trip/pip/header-fixture');
 await p.getByRole('region',{name:'Schedule',exact:true}).waitFor();
 const before=await raw();await check();
 assert.equal(await p.locator('.ww-trip-date-tab:visible').count(),7);
 if(process.env.TRIP_HEADER_PROOF){await p.evaluate(()=>document.activeElement?.blur());await p.screenshot({path:process.env.TRIP_HEADER_PROOF+'/osaka-header-'+width+'.png',animations:'disabled'});}
 for(const label of ['My Routes','What If','My Spending','My Memories','My Itinerary']){
  await tabs.getByRole('link',{name:label,exact:true}).click();await check();
 }
 await overview.click();await check();
 assert.equal(await raw(),before);
 // Native link remains keyboard operable and leads to the same journeys list.
 await link.focus();assert.equal(await link.evaluate(el=>el===document.activeElement),true);
 await p.keyboard.press('Enter');await p.waitForURL('**/trip#trip-plans');
 assert.equal(await raw(),before);
 assert.ok(!calls.some(path=>/route-estimate|travel-agent/.test(path)),calls.join(','));
});
