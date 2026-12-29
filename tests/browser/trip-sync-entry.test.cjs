const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');
const skip=process.env.TEST_TRIP_SYNC!=='true';
for(const width of [360,1280])test('Trip sync is discoverable and opens the email form without creating an account at '+width,{skip},async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce'});
 // Keep the active-trip fixture on its travel date regardless of the CI calendar.
 await page.clock.setFixedTime(new Date('2026-12-12T03:00:00Z'));
 let remoteAuthWrites=0, remoteSyncCalls=0;
 await page.addInitScript(()=>{
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'privacy-fixture-trip',name:'Offline fixture trip',
   destination:'Tokyo',currency:'JPY',budget:1000,startDate:'2026-12-12',createdAt:'2026-12-11T00:00:00Z',
   days:[{items:[{title:'Fixture museum',time:'10:00'}]}]}]));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',currencyManual:true,
   saved:[{id:'fixture-favorite',kind:'attraction',name:'A local favorite'}],
   expenses:[{id:'fixture-expense',name:'A local expense',amount:200,category:'Food',day:'2026-12-12',currency:'AUD'}]}));
 });
 await page.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(/googleapis\.com$/.test(u.hostname)&&/signUp|signInWithPassword|sendOobCode/.test(u.pathname))remoteAuthWrites++;
  if(u.hostname==='firestore.googleapis.com')remoteSyncCalls++;
  if(u.origin!==new URL(base).origin)return r.abort();
  return r.continue();
 });
 await page.goto(base+'/trip');
 const sync=page.getByRole('region',{name:'Trip sync',exact:true});
 const entry=page.getByRole('link',{name:'My Account / Sync',exact:true});
 await entry.waitFor();
 assert.equal(await entry.getAttribute('href'),'/trip#trip-sync');
 const saved=page.getByRole('heading',{name:'Offline fixture trip'});
 await saved.waitFor();

 await entry.click();
 await page.waitForURL('**/trip#trip-sync');
 assert.equal(await saved.isVisible(),false);
 await sync.getByLabel('Email',{exact:true}).waitFor();
 assert.equal(await sync.count(),1);
 await sync.getByText('Trips stay on this device. Sign in to back them up or bring them to another device.',{exact:true}).waitFor();
 await sync.getByText(/In this browser, signing out stops cloud sync and opens the separate guest workspace/).waitFor();
 assert.equal(await sync.getByRole('link',{name:'Review local data and backup controls',exact:true}).getAttribute('href'),'/privacy');
 assert.equal(await sync.getByRole('region',{name:'WanderWhiz cloud backup',exact:true}).count(),0);
 assert.equal(await page.getByRole('heading',{name:'Back up and move trips',exact:true}).count(),1);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert.equal(await page.evaluate(()=>document.activeElement.id),'trip-sync');
 await sync.getByLabel('Password',{exact:true}).waitFor();
 assert.equal(await sync.getByRole('button',{name:'Create an account'}).count(),1);
 await sync.getByRole('button',{name:'Forgot password?',exact:true}).click();
 await sync.getByRole('button',{name:'Send reset email',exact:true}).waitFor();
 assert.ok(await sync.getByLabel('Email',{exact:true}).evaluate(el=>el===document.activeElement));
 await sync.getByRole('button',{name:'Back',exact:true}).click();
 await sync.getByLabel('Password',{exact:true}).waitFor();
 assert.ok(await sync.getByLabel('Email',{exact:true}).evaluate(el=>el===document.activeElement));
 assert.equal(remoteAuthWrites,0);
 assert.equal(remoteSyncCalls,0);
 await page.goto(base+'/help');
 const trail=page.getByRole('navigation',{name:'Journey stops'});
 const tripStop=trail.getByRole('button',{name:'My Trip',exact:true});
 await tripStop.waitFor(); // Wait for the lazy guide, then verify the full set of stops.
 assert.equal(await trail.getByRole('button').count(),5);
 await tripStop.click();
 const guideLink=page.getByRole('link',{name:/^(?:Sync a trip by email|Back up or copy trips)$/});
 await guideLink.waitFor();
 assert.equal(await guideLink.getAttribute('href'),'/trip#trip-sync');
 await guideLink.click();
 await page.waitForURL('**/trip#trip-sync');
 await sync.getByLabel('Email',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>document.activeElement.id),'trip-sync');
 assert.equal(remoteAuthWrites,0);
 assert.equal(remoteSyncCalls,0);
});

test('retired account addresses retain their existing redirect without signing in',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage();
 const external=[];
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin===new URL(base).origin)return route.continue();
  if(/googleapis\.com$/.test(url.hostname))external.push(url.hostname);
  return route.abort();
 });
 for(const path of ['/Login','/Signup','/forgetPassword','/profile','/update-profile']){
  await page.goto(base+path);
  await page.waitForURL('**/events');
  assert.equal(new URL(page.url()).pathname,'/events');
 }
 assert.deepEqual(external,[]);
});
