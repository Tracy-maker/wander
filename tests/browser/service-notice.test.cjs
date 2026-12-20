const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname));
async function open(t,viewport={width:390,height:844}){
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport,reducedMotion:'reduce'});
 await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
 return page;
}
test('a failed data section offers retry; empty results are not maintenance',async t=>{
 const page=await open(t);
 await page.addInitScript(()=>localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({manual:true,primary:{name:'Melbourne',country:'Australia',lat:-37.81,lng:144.96,zone:'Australia/Melbourne'},favorite:null})));
 let working=false;
 await page.route('**/api/events?*',r=>working?r.fulfill({json:{events:[],sources:[],partial:false}}):r.fulfill({status:503,json:{message:'Synthetic failure'}}));
 await page.goto(base+'/events');
 const error=page.locator('[data-service-state=unavailable]');
 await error.getByText(/event listings are unavailable/).waitFor();
 assert.equal(await error.locator('svg').count(),2);
 assert.equal(await page.getByText(/No verified listings for (?:today|this date)/).count(),0);
 working=true;await error.getByRole('button',{name:'Retry'}).click();
 const empty=page.locator('[data-service-state=empty]');
 await empty.getByText(/No verified listings for (?:today|this date)/).waitFor();
 assert.equal(await empty.locator('svg').count(),1);
 assert.equal(await page.locator('[data-service-state=maintenance]').count(),0);
});
test('offline keeps the navigation and local plans available anywhere in the app',async t=>{
 const page=await open(t);
 await page.addInitScript(()=>Object.defineProperty(navigator,'onLine',{value:false,configurable:true}));
 await page.goto(base+'/trip');
 await page.getByText(/No internet connection. Trips and other information/).waitFor();
 const nav=page.getByRole('navigation',{name:'My Trip sections'});
 await nav.waitFor();
 assert.deepEqual(await nav.getByRole('link').allTextContents(),['My Journeys','My Favorites','Daily Spending','My Account / Sync']);
 await page.getByRole('link',{name:'Make a trip',exact:true}).waitFor();
 await nav.getByRole('link',{name:'My Favorites'}).click();
 await page.getByRole('heading',{name:'Places you’ve saved'}).waitFor();
 assert.equal(await page.getByText('Your itineraries',{exact:true}).count(),0);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
});
test('maintenance has its own repair crew, with reduced-motion support',async t=>{
 const page=await open(t);
 await page.goto(base+'/maintenance');
 const card=page.locator('[data-service-state=maintenance]');
 await card.getByText('This page is being worked on.').waitFor();
 const img=card.locator('img');
 await img.waitFor();assert.equal(await img.getAttribute('src'),'/wander-repair-crew.svg');
 await page.waitForFunction(()=>document.querySelector('[data-service-state=maintenance] img')?.naturalWidth>0);
 const asset=await page.request.get(base+'/wander-repair-crew.svg');
 assert.ok(asset.ok());assert.match(await asset.text(),/prefers-reduced-motion/);
 await card.getByRole('link',{name:'Return home'}).click();
 assert.equal(new URL(page.url()).pathname,'/');
});
