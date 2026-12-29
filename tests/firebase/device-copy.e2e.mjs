/** Optional isolated browser check. Never point at a hosted Firebase project. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,sep,extname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {build} from 'vite';
import {createRequire} from 'node:module';
console.log('firebase-e2e-stage: entry');
const {chromium}=createRequire(import.meta.url)('playwright');
const project='demo-wander-cross-device';
const authHost=process.env.FIREBASE_AUTH_EMULATOR_HOST;
const firestoreHost=process.env.FIRESTORE_EMULATOR_HOST;
assert.match(authHost??'',/^127\.0\.0\.1:\d+$/);
assert.match(firestoreHost??'',/^127\.0\.0\.1:\d+$/);
assert.equal(process.env.GCLOUD_PROJECT,project);
Object.assign(process.env,{
 REACT_APP_FIREBASE_API_KEY:'emulator-fixture-not-a-real-key',
 REACT_APP_FIREBASE_AUTH_DOMAIN:project+'.invalid',REACT_APP_FIREBASE_PROJECT_ID:project,
 REACT_APP_FIREBASE_APP_ID:'emulated-client-app',REACT_APP_TRIP_SYNC_ENABLED:'true',
 REACT_APP_TRIP_WORKSPACE_ENABLED:'true',REACT_APP_TRIP_STAY_SYNC_ENABLED:'true',
});
const email='transfer-'+randomUUID()+'@example.invalid',password=randomUUID()+'!local-fixture';
const key='wander.pip.itineraries.v1';
const day='2026-12-12';
const confirmedOsaka={name:'Osaka, Japan',country:'JP',lat:34.6937,lng:135.5023,zone:'Asia/Tokyo',providerId:'geonames:1853909',region:'Osaka'};
const planningPreferences={food:'local',sight:'culture',pace:'balanced'};
const trip=(id,name)=>({id,name,destinationCity:confirmedOsaka,planningPreferences,createdAt:'2026-12-11T00:00:00.000Z',destination:'Osaka',startDate:day,currency:'JPY',budget:8000,days:[{id:'fixture-day',items:[{id:'fixture-stop',title:'Fixture museum',time:'10:00'}]}]});
const authUrl='http://'+authHost;
async function auth(action,data){
 const r=await fetch(authUrl+'/identitytoolkit.googleapis.com/v1/accounts:'+action+'?key=fixture',{
  method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data),
 });
 assert.equal(r.status,200,'Local Auth emulator rejected '+action);
 return r.json();
}
console.log('firebase-e2e-stage: loopback-guard');
const out=await mkdtemp(resolve(tmpdir(),'wander-device-copy-'));
let server,browser;
try{
 console.log('firebase-e2e-stage: build');
 await build({build:{outDir:out,emptyOutDir:true},plugins:[{
  name:'local-firebase-test-only',enforce:'pre',
  transform(code,id){
   if(id.replaceAll('\\','/').endsWith('/src/app/components/TravelWorkspacePanel.tsx'))
    return code.replace("catch(error){status(human(error));}","catch(error){console.warn('FIREBASE-WORKSPACE-DIAG', ['aborted','unavailable','deadline-exceeded','permission-denied','unauthenticated','failed-precondition','cancelled','resource-exhausted'].includes(error?.code)?error.code:/^Your cloud workspace changed/.test(error?.message||'')?'workspace-changed':/^The cloud workspace/.test(error?.message||'')?'workspace-inconsistent':/^A saved record/.test(error?.message||'')?'local-record-invalid':/^Could not apply|^Could not finish applying/.test(error?.message||'')?'local-apply-failed':/^The account on this browser changed|^Account changed/.test(error?.message||'')?'identity-changed':'unknown');status(human(error));}");
   if(id.replaceAll('\\','/').endsWith('/src/app/components/DeviceBackup.tsx'))
    return code.replace("catch(()=>{if(active)setLoadFailed(true);})","catch(error=>{console.warn('FIREBASE-DIAG', ['aborted','unavailable','deadline-exceeded','permission-denied','unauthenticated','failed-precondition','cancelled'].includes(error?.code)?error.code:error?.name||'unknown');if(active)setLoadFailed(true);})");
   if(!id.replaceAll('\\','/').endsWith('/src/firebase.ts'))return null;
   return 'import {workspaceLocalStorage as testWorkspaceStorage} from "./utils/deviceWorkspaceScope";import {connectAuthEmulator as testAuth} from "firebase/auth";import {connectFirestoreEmulator as testDb,getFirestore as firebaseDb} from "firebase/firestore";\n'+code+
    '\nif(!app||!auth||config.projectId!=='+JSON.stringify(project)+')throw Error("Expected demo Firebase project");\n'+
    'testAuth(auth,'+JSON.stringify(authUrl)+',{disableWarnings:true});testDb(firebaseDb(app),"127.0.0.1",'+Number(firestoreHost.split(':')[1])+');window.__workspaceFixture=()=>testWorkspaceStorage();';
  }
 }]});
 const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
 server=createServer(async(req,res)=>{
  try{
   const path=new URL(req.url,'http://127.0.0.1').pathname;
   if(path==='/api/trip-location'){res.writeHead(200,{'content-type':'application/json'});return res.end(JSON.stringify({country:'JP',currency:'JPY'}));}
   if(path.startsWith('/api/')){res.writeHead(404);return res.end();}
   const file=resolve(out,path==='/'||!extname(path)?'index.html':'.'+path);
   if(!file.startsWith(out+sep)){res.writeHead(404);return res.end();}
   const bytes=await readFile(file);res.writeHead(200,{'content-type':types[extname(file)]??'application/octet-stream'});res.end(bytes);
  }catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 console.log('firebase-e2e-stage: chromium');
 browser=await chromium.launch(process.env.WANDER_TEST_CHROMIUM?{executablePath:process.env.WANDER_TEST_CHROMIUM}:{});
 async function profile(viewport,trips,create=false){
  const ctx=await browser.newContext({viewport});
  await ctx.route('**/*',r=>[new URL(origin).host,authHost,firestoreHost].includes(new URL(r.request().url()).host)?r.continue():r.abort());
  await ctx.addInitScript(({key,trips})=>{if(!localStorage.getItem('__firebase_fixture_seeded')){localStorage.setItem('__firebase_fixture_seeded','yes');localStorage.setItem(key,JSON.stringify(trips));}},{key,trips});
  const page=await ctx.newPage();page.setDefaultTimeout(30000);
  page.on('console',msg=>{if(/^FIREBASE-(?:WORKSPACE-)?DIAG /.test(msg.text()))console.log(msg.text());});
  await page.goto(origin+'/trip#trip-sync');
  if(create) await page.getByRole('button',{name:'Create an account',exact:true}).click();
  await page.getByLabel('Email',{exact:true}).fill(email);
  await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByRole('button',{name:create?'Create an account':'Sign in',exact:true}).click();
  if(create){
   await page.getByText('Check your inbox and verify your email before you sync.',{exact:true}).waitFor();
   assert.equal(await page.getByRole('region',{name:'WanderWhiz cloud backup',exact:true}).count(),0,
    'Email verification must gate cloud controls.');
   const delivery=await fetch(authUrl+'/emulator/v1/projects/'+project+'/oobCodes');
   assert.equal(delivery.status,200);
   const code=(await delivery.json()).oobCodes?.find(record=>record.email===email&&record.requestType==='VERIFY_EMAIL')?.oobCode;
   assert.ok(typeof code==='string'&&code.length>0,'No verification action code in the local emulator.');
   await auth('update',{oobCode:code});
   // Hold the first loopback secure-token exchange after the profile reload.
   // The profile can say "verified" before the token used by Firestore does.
   console.log('firebase-e2e-stage: verification-token-refresh');
   let release,refreshStarted;
   const refreshGate=new Promise(resolve=>{release=resolve;});
   const refreshSeen=new Promise(resolve=>{refreshStarted=resolve;});
   const isRefresh=url=>url.host===authHost&&url.pathname==='/securetoken.googleapis.com/v1/token';
   const onRefresh=async route=>{refreshStarted();await refreshGate;await route.continue();};
   await ctx.route(isRefresh,onRefresh,{times:1});
   await page.getByRole('button',{name:'I’ve verified my email',exact:true}).click();
   try{
    await Promise.race([refreshSeen,new Promise((_,reject)=>{
     const timer=setTimeout(()=>reject(Error('Local token refresh was not requested.')),8000);
     timer.unref();
    })]);
    await assert.rejects(page.getByRole('region',{name:'WanderWhiz cloud backup',exact:true})
     .waitFor({state:'visible',timeout:450}),{name:'TimeoutError'},
     'Cloud backup must stay hidden while the refreshed verified token is pending.');
   }finally{release();}
   console.log('Verified browser enrollment, email ownership gate, and emulator-only verification action.');
  }
  await page.getByRole('heading',{name:'Move trips between devices',exact:true}).waitFor();
  if(trips.length){
   // No historical records can be assigned to an account without consent.
   await page.getByRole('button',{name:'Review older records',exact:true}).click();
   const move=page.getByRole('button',{name:'Move to private archive and import',exact:true});assert.equal(await move.isEnabled(),false);
   await page.getByRole('checkbox',{name:/I confirm these records belong to me/}).check();await move.click();
   await page.getByText(/Original records archived privately/).waitFor();
   assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),null,'Legacy source must be hidden after archive move.');
  }
  return page;
 }
 console.log('firebase-e2e-stage: signup');
 const desktop=await profile({width:1280,height:900},[trip('desktop','Legacy Osaka'),trip('shared','Desktop version')],true);
 const read=p=>p.evaluate(key=>window.__workspaceFixture().getItem(key)??'[]',key);
 // In the two-level My Trip layout, account and journey lists deliberately
 // live on different screens. Verify the actual cards in a separate tab on
 // the same device, without closing the active sync review.
 const inspectJourneys=async(page,check)=>{
  const journeys=await page.context().newPage();
  journeys.setDefaultTimeout(30000);
  try{
   await journeys.goto(origin+'/trip');
   await journeys.getByRole('link',{name:'My Journeys',exact:true}).waitFor();
   return await check(journeys);
  }finally{await journeys.close();}
 };
 // The fixed historical fixtures now appear in Trip history rather than the active list.
 // Verify the actual visible restored card, not merely a matching local record.
 const waitForSavedJourney=async(view,name)=>{
  const cardTitle=view.locator('h3').and(view.getByText(name,{exact:true}));
  await cardTitle.waitFor({state:'attached'});
  if(!await cardTitle.isVisible())await view.getByRole('button',{name:'View history',exact:true}).click();
  await view.getByRole('heading',{name,exact:true}).waitFor();
 };
 const original=await read(desktop);
 console.log('firebase-e2e-stage: stale-individual');
 const individualCopies=desktop.getByText('Manage individual trip copies',{exact:true});
 await individualCopies.click();
 const localCopies=desktop.getByRole('region',{name:'Trips on this device',exact:true});
 const savedCopies=desktop.getByRole('region',{name:'Trips in your account',exact:true});
 const individualConfirmation=desktop.getByRole('group',{name:'Confirm trip sync',exact:true});
 await localCopies.getByRole('listitem').filter({hasText:'Desktop version'}).getByRole('button',{name:'Save cloud copy',exact:true}).click();
 await desktop.evaluate(key=>{
  const rows=JSON.parse(window.__workspaceFixture().getItem(key));
  window.__workspaceFixture().setItem(key,JSON.stringify(rows.map(row=>row.id==='shared'?{...row,name:'Concurrent upload edit'}:row)));
 },key);
 await individualConfirmation.getByRole('button',{name:'Confirm',exact:true}).click();
 await desktop.getByRole('status').filter({hasText:'Review the latest local trip before uploading.'}).waitFor();
 assert.equal(await savedCopies.getByRole('listitem').filter({hasText:'Desktop version'}).count(),0,'stale upload must not create cloud copy');
 await desktop.evaluate(({key,original})=>{window.__workspaceFixture().setItem(key,original);window.dispatchEvent(new Event('wander:itineraries-changed'));},{key,original});
 await localCopies.getByRole('listitem').filter({hasText:'Desktop version'}).getByRole('button',{name:'Save cloud copy',exact:true}).click();
 await individualConfirmation.getByRole('button',{name:'Confirm',exact:true}).click();
 await savedCopies.getByRole('listitem').filter({hasText:'Desktop version'}).getByRole('button',{name:'Copy to this device',exact:true}).click();
 await individualConfirmation.getByText(/replaces any local copy/).waitFor();
 await desktop.evaluate(({key})=>{
  const rows=JSON.parse(window.__workspaceFixture().getItem(key));
  window.__workspaceFixture().setItem(key,JSON.stringify(rows.map(row=>row.id==='shared'?{...row,name:'Concurrent local edit'}:row)));
 },{key});
 const edited=await read(desktop);
 await individualConfirmation.getByRole('button',{name:'Confirm',exact:true}).click();
 await desktop.getByRole('status').filter({hasText:'This device already has a changed copy of this trip.'}).waitFor();
 assert.equal(await read(desktop),edited,'Stale same-ID confirmation must never replace the newer local record.');
 await desktop.evaluate(({key,original})=>window.__workspaceFixture().setItem(key,original),{key,original});
 await individualCopies.click();
 console.log('Verified stale individual cloud download cannot overwrite a newer same-ID device edit.');
 console.log('firebase-e2e-stage: desktop-backup');
 console.log('firebase-e2e-stage: desktop-backup-entry');
 const desktopBackup=desktop.getByRole('region',{name:'WanderWhiz cloud backup',exact:true});
 const desktopNext=desktopBackup.getByLabel('Your next sync step');
 const desktopBackUp=desktopNext.getByRole('button',{name:'Confirm sync',exact:true});
 await desktopNext.getByRole('heading',{name:'Sync 2 trips to your account?',exact:true}).waitFor();
 assert.equal(await desktopNext.getByRole('button').count(),1);
 assert.equal(await desktopBackup.getByRole('button',{name:'Download device copy',exact:true}).count(),0);
 assert.equal(await read(desktop),original,'Sign-in must not send any trips automatically.');
 // Leave both a new phone and a phone with local edits open before first sync.
 const cleanPhone=await profile({width:320,height:740},[]);
 const cleanBackup=cleanPhone.getByRole('region',{name:'WanderWhiz cloud backup',exact:true});
 await cleanBackup.getByRole('heading',{name:'No trips to sync here yet',exact:true}).waitFor();
 assert.equal(await cleanBackup.getByRole('button',{name:'Confirm sync',exact:true}).count(),0);
 const phone=await profile({width:390,height:820},[trip('phone','Phone original'),trip('shared','Phone edit')]);
 const phoneBackup=phone.getByRole('region',{name:'WanderWhiz cloud backup',exact:true});
 await phoneBackup.getByRole('heading',{name:'Sync 2 trips to your account?',exact:true}).waitFor();
 await desktopBackUp.click();
 await desktopBackup.getByRole('status').filter({hasText:'Trips saved to your account.'}).waitFor();
 assert.equal(await desktopBackup.getByRole('group',{name:'Confirm device backup action',exact:true}).count(),0,
  'The first sync should only require confirming the prompt.');
 await desktopNext.getByRole('link',{name:'Open My Journeys',exact:true}).waitFor();
 const desktopTools=desktopBackup.getByText('Backup, files & recovery',{exact:true});
 await desktopTools.click();
 const advancedSend=desktopBackup.getByRole('button',{name:'Send a full device copy',exact:true});
 await advancedSend.click();
 const confirmation=desktopBackup.getByRole('group',{name:'Confirm device backup action',exact:true});
 await confirmation.getByRole('heading',{name:'Replace cloud copy?',exact:true}).waitFor();
 await desktop.waitForFunction(()=>document.activeElement?.textContent==='Replace cloud copy?'&&document.activeElement.tagName==='H4');
 await confirmation.getByRole('button',{name:'Cancel',exact:true}).click();
 await desktop.waitForFunction(()=>document.activeElement?.textContent==='Send a full device copy'&&document.activeElement.tagName==='BUTTON');
 await desktopTools.click();
 assert.equal(await read(desktop),original);
 const syncStatus=desktop.getByRole('group',{name:'Account and storage status'});
 // A server acknowledgement is not the same as an automatic sync timestamp.
 await syncStatus.getByText('Last account check:',{exact:false}).waitFor();
 await desktop.context().setOffline(true);
 await syncStatus.getByText('Offline',{exact:true}).waitFor();
 await desktop.context().setOffline(false);
 await syncStatus.getByText('Account checked',{exact:true}).waitFor();
 assert.equal(await inspectJourneys(phone,page=>page.locator('h3').and(page.getByText('Legacy Osaka',{exact:true})).count()),0);
 const firstPhoneCopy=await read(phone);
 const phoneTools=phoneBackup.getByText('Backup, files & recovery',{exact:true});
 await phoneTools.click();
 await phoneBackup.getByRole('button',{name:'Check account again',exact:true}).click();
 await phoneBackup.getByRole('heading',{name:'1 trip with different versions',exact:true}).waitFor();
 await phoneTools.click();
 await phoneBackup.getByRole('button',{name:'Review trip versions',exact:true}).click();
 const updateReview=phoneBackup.getByRole('group',{name:'Confirm device backup action',exact:true});
 await updateReview.getByText('1 to add, 1 to update.',{exact:true}).waitFor();
 assert.equal(await read(phone),firstPhoneCopy);
 await updateReview.getByRole('button',{name:'Keep my trips',exact:true}).click();
 assert.equal(await read(phone),firstPhoneCopy);
 console.log('Verified an already-open phone can fetch the latest cloud backup without signing in again.');
 assert.equal(await phoneBackup.getByLabel('Your next sync step').getByRole('button').count(),1);
 assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert.equal(await phoneBackup.getByRole('button',{name:'Restore cloud backup',exact:true}).count(),0);
 const management=phoneBackup.getByText('Backup, files & recovery',{exact:true});
 await management.click();
 await phoneBackup.getByRole('button',{name:'Restore cloud backup',exact:true}).waitFor();
 await phoneBackup.getByRole('button',{name:'Delete cloud backup',exact:true}).click();
 const deletion=phoneBackup.getByRole('group',{name:'Confirm device backup action',exact:true});
 await deletion.getByText('Delete this cloud backup? Copies on your devices will remain.',{exact:true}).waitFor();
 await deletion.getByRole('button',{name:'Cancel',exact:true}).click();
 await management.click();
 assert.equal(await phoneBackup.getByRole('button',{name:'Restore cloud backup',exact:true}).count(),0);
 await phoneBackup.getByRole('button',{name:'Review trip versions',exact:true}).click();
 await updateReview.getByRole('button',{name:'Add missing trips only',exact:true}).click();
 await inspectJourneys(phone,view=>waitForSavedJourney(view,'Legacy Osaka'));
 const once=await read(phone);
 const trips=JSON.parse(once);
 assert.deepEqual(trips.map(record=>record.name),['Phone original','Phone edit','Legacy Osaka']);
 assert.equal(trips[2].days[0].items[0].id,'fixture-stop');
 await phoneBackup.getByRole('button',{name:'Review trip versions',exact:true}).click();
 await updateReview.getByText('0 to add, 1 to update.',{exact:true}).waitFor();
 assert.equal(await updateReview.getByRole('button',{name:'Add missing trips only',exact:true}).count(),0);
 await updateReview.getByRole('button',{name:'Keep my trips',exact:true}).click();
 assert.equal(await read(phone),once);
 assert.equal(await read(desktop),original);
 // Simulate returning to the already-open phone after the read cooldown.
 await cleanPhone.clock.setFixedTime(new Date(Date.now()+12_000));
 await cleanPhone.bringToFront();
 await cleanPhone.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await cleanBackup.getByRole('heading',{name:'Sync 2 trips to this device?',exact:true}).waitFor();
 console.log('Verified that returning to the phone rechecks the account without writing a trip.');
 const getTrips=cleanBackup.getByRole('button',{name:'Confirm sync',exact:true});
 const cleanNext=cleanBackup.getByLabel('Your next sync step');
 assert.equal(await cleanNext.getByRole('button').count(),1);
 assert.deepEqual(JSON.parse(await read(cleanPhone)),[],'Checking the account must not import without confirmation.');
 await getTrips.click();
 await cleanBackup.getByRole('status').filter({hasText:'2 trips added to this device'}).waitFor();
 assert.equal(await cleanBackup.getByRole('group',{name:'Confirm device backup action',exact:true}).count(),0);
 assert.deepEqual(JSON.parse(await read(cleanPhone)).map(row=>row.name),['Legacy Osaka','Desktop version']);
 for(const row of JSON.parse(await read(cleanPhone))){assert.deepEqual(row.destinationCity,confirmedOsaka);assert.deepEqual(row.planningPreferences,planningPreferences);}
 await inspectJourneys(cleanPhone,view=>waitForSavedJourney(view,'Legacy Osaka'));
 await cleanNext.getByRole('heading',{name:'All 2 trips from your account are here',exact:true}).waitFor();
 assert.equal(await getTrips.count(),0);
 await cleanNext.getByRole('link',{name:'Open My Journeys',exact:true}).click();
 await waitForSavedJourney(cleanPhone,'Legacy Osaka');
 assert.equal(JSON.parse(await read(cleanPhone)).length,2);
 assert.ok(await cleanPhone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await cleanPhone.context().close();
 console.log('Verified one-click transfer, an idempotent repeat, and safe mobile conflict handling.');
 const localEdited=trip('shared','Desktop version');
 localEdited.days[0].items[0].title='Local gallery visit';
 console.log('firebase-e2e-stage: conflict-receiving');
 const receiving=await profile({width:390,height:820},[trip('other','Only on this device'),localEdited]);
 await receiving.getByRole('button',{name:'Review trip versions',exact:true}).click();
 await receiving.getByText('1 to add, 1 to update.',{exact:true}).waitFor();
 await receiving.getByText(/Replace from backup: Desktop version/).click();
 await receiving.getByText(/Local gallery visit/).waitFor();
 await receiving.getByText(/Fixture museum/).first().waitFor();
 await receiving.getByRole('button',{name:'Use sent trip versions',exact:true}).click();
 await receiving.getByRole('status').filter({hasText:'2 trip changes applied'}).waitFor();
 await inspectJourneys(receiving,view=>waitForSavedJourney(view,'Desktop version'));
 assert.deepEqual(JSON.parse(await read(receiving)).map(t=>t.name),['Only on this device','Desktop version','Legacy Osaka']);
 assert.equal(JSON.parse(await read(receiving)).find(t=>t.id==='shared').days[0].items[0].title,'Fixture museum');
 assert.equal(await read(desktop),original);
 console.log('firebase-e2e-stage: workspace');
 const openWorkspace=async page=>{
  const view=page.getByRole('region',{name:'Travel workspace',exact:true});
  await view.getByRole('button',{name:'Open workspace',exact:true}).click();
  await view.getByRole('button',{name:'Review device and cloud',exact:true}).click();
  await view.getByRole('group',{name:'Review workspace changes',exact:true}).waitFor();
  return view;
 };
 console.log('firebase-e2e-stage: workspace-desktop-open');
 const deskWorkspace=await openWorkspace(desktop);
 console.log('firebase-e2e-stage: workspace-desktop-confirm');
 await deskWorkspace.getByRole('button',{name:'Confirm workspace changes',exact:true}).click();
 await deskWorkspace.getByText(/Workspace saved\. Other connected devices/).waitFor();
 await deskWorkspace.getByRole('checkbox',{name:/Sync new records/}).check();
 console.log('firebase-e2e-stage: workspace-phone-open');
 const phoneWorkspace=await openWorkspace(phone);
 console.log('firebase-e2e-stage: workspace-phone-conflict');
 const conflict=phoneWorkspace.getByLabel(/Choose a version for trip plan/);
 console.log('firebase-e2e-stage: workspace-phone-replacement-guard');
 await conflict.selectOption('cloud');
 await phoneWorkspace.getByRole('button',{name:'Confirm workspace changes',exact:true}).click();
 await phoneWorkspace.getByText(/Download a fresh device copy first/).waitFor();
 assert.equal(await read(phone),once);
 console.log('firebase-e2e-stage: workspace-phone-keep-local');
 await conflict.selectOption('local');
 // Create a genuinely competing, unpublished edit on desktop before the phone
 // sends its own edit (without firing desktop's save event yet).
 await desktop.evaluate(key=>{
  const rows=JSON.parse(window.__workspaceFixture().getItem(key));
  window.__workspaceFixture().setItem(key,JSON.stringify(rows.map(row=>row.id==='shared'?{...row,name:'Unpublished desktop edit'}:row)));
 },key);
 await phoneWorkspace.getByRole('button',{name:'Confirm workspace changes',exact:true}).click();
 await phoneWorkspace.getByText(/Workspace saved\. Other connected devices/).waitFor();
 console.log('firebase-e2e-stage: workspace-desktop-conflict-pause');
 await deskWorkspace.getByText(/Sync paused. Review conflicting edits/).waitFor();
 const desktopBeforeReview=await read(desktop);
 assert.equal(JSON.parse(desktopBeforeReview).some(row=>row.id==='phone'),false,'mixed incoming replacement and additions must await review');
 assert.equal(JSON.parse(desktopBeforeReview).find(row=>row.id==='shared').name,'Unpublished desktop edit');
 console.log('firebase-e2e-stage: workspace-desktop-choose-conflict');
 const desktopConflict=deskWorkspace.getByLabel(/Choose a version for trip plan/);
 await deskWorkspace.getByText(/Unpublished desktop edit.*Phone edit/).waitFor();
 await desktopConflict.selectOption('cloud');
 await deskWorkspace.getByRole('button',{name:'Confirm workspace changes',exact:true}).click();
 await deskWorkspace.getByText(/Download a fresh device copy first/).waitFor();
 assert.equal(await read(desktop),desktopBeforeReview);
 console.log('firebase-e2e-stage: workspace-desktop-export-and-confirm');
 await deskWorkspace.getByRole('button',{name:'Download a device copy',exact:true}).click();
 await deskWorkspace.getByRole('button',{name:'Confirm workspace changes',exact:true}).click();
 console.log('firebase-e2e-stage: workspace-desktop-reloaded-journeys');
 await inspectJourneys(desktop,view=>waitForSavedJourney(view,'Phone original'));
 await inspectJourneys(desktop,view=>waitForSavedJourney(view,'Phone edit'));
 assert.equal(JSON.parse(await read(desktop)).find(row=>row.id==='shared').name,'Phone edit');
 await deskWorkspace.getByRole('checkbox',{name:/Sync new records/}).check();
 await phoneWorkspace.getByRole('checkbox',{name:/Sync new records/}).check();
 // After both sessions confirm the same base, a one-sided Day 2/plan budget
 // edit arrives without another confirmation. Day 1 must remain unchanged.
 console.log('firebase-e2e-stage: workspace-reenable-auto');
 const oldFirstDay=JSON.parse(await read(phone)).find(row=>row.id==='shared').days[0];
 const syncBudget=page=>page.evaluate(()=>window.__workspaceFixture().getItem('wander.workspace-background-window.v1'));
 // The no-op navigation gate starts only after both opt-ins have the same
 // acknowledged Firestore revision and timestamp. If the SDK's transaction
 // cache has not resolved a timestamp yet, the existing background policy
 // may perform one bounded reconciliation; it is not a navigation read.
 const beforeReadyPhoneBudget=await syncBudget(phone);
 const beforeReadyDeskBudget=await syncBudget(desktop);
 const knownBaseline=page=>page.evaluate(()=>{
  const record=JSON.parse(window.__workspaceFixture().getItem('wander.workspace-background.v1')??'null');
  return record&&typeof record.headStamp==='string'?{revision:record.revision,headStamp:record.headStamp}:null;
 });
 const readyBaseline=async page=>{
  await page.waitForFunction(()=>{const r=JSON.parse(window.__workspaceFixture().getItem('wander.workspace-background.v1')??'null');return Number.isSafeInteger(r?.revision)&&/^-?\d{1,15}:\d{1,9}$/.test(r?.headStamp??'');});
  return knownBaseline(page);
 };
 const [deskBase,phoneBase]=await Promise.all([readyBaseline(desktop),readyBaseline(phone)]);
 assert.deepEqual(phoneBase,deskBase,'both devices must start navigation from the same confirmed cloud revision');
 const count=value=>JSON.parse(value??'null')?.count??0;
 const initialPhoneBudget=await syncBudget(phone);
 assert.ok(count(initialPhoneBudget)-count(beforeReadyPhoneBudget)<=1,'phone readiness must not repeatedly load the workspace');
 assert.ok(count(await syncBudget(desktop))-count(beforeReadyDeskBudget)<=1,'desktop readiness must not repeatedly load the workspace');
 await desktop.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Travel Essentials',exact:true}).click();
 await desktop.getByRole('heading',{name:'Weather',exact:true}).waitFor();
 console.log('firebase-e2e-stage: workspace-phone-reload-opt-in');
 await phone.goto(new URL('/time',phone.url()).href);
 await phone.reload(); // Firebase auth + this device's opt-in must survive a new document.
 await phone.getByRole('heading',{level:1}).waitFor();
 await phone.evaluate(()=>{window.dispatchEvent(new Event('focus'));window.dispatchEvent(new Event('online'));});
 await phone.waitForTimeout(1800);
 assert.equal(await syncBudget(phone),initialPhoneBudget,'unchanged routes/focus must not load the whole workspace');
 console.log('firebase-e2e-stage: workspace-phone-offline');
 await phone.context().setOffline(true);

 await desktop.evaluate(key=>{
  const rows=JSON.parse(window.__workspaceFixture().getItem(key));
  const plan=rows.find(row=>row.id==='shared');
  plan.budget=12000;
  plan.days=[plan.days[0],{id:'day-two',day:2,items:[{id:'new-gallery',title:'Day two gallery fixture',time:'13:15'}]}];
  window.__workspaceFixture().setItem(key,JSON.stringify(rows));
  window.dispatchEvent(new Event('wander:itineraries-changed'));
 },key);
 await phone.waitForTimeout(1700);
 assert.notEqual(JSON.parse(await read(phone)).find(row=>row.id==='shared').budget,12000,'offline phone must keep its saved copy');
 console.log('firebase-e2e-stage: workspace-phone-reconnect');
 await phone.context().setOffline(false);
 await phone.waitForFunction(key=>{
  const row=JSON.parse(window.__workspaceFixture().getItem(key)).find(row=>row.id==='shared');
  return row?.budget===12000&&row.days[1]?.items[0]?.title==='Day two gallery fixture';
 },key);
 const phoneTrip=JSON.parse(await read(phone)).find(row=>row.id==='shared');
 assert.deepEqual(phoneTrip.destinationCity,confirmedOsaka);assert.deepEqual(phoneTrip.planningPreferences,planningPreferences);
 const firstDay=phoneTrip.days[0];
 assert.equal(firstDay.id,oldFirstDay.id);
 const activityOrder=day=>day.items.map(({id,title,time})=>({id,title,time}));
 assert.deepEqual(activityOrder(firstDay),activityOrder(oldFirstDay));
 await desktop.getByRole('link',{name:'My trip',exact:true}).first().click();
 await phone.goto(new URL('/trip',phone.url()).href);
 for(const page of [desktop,phone])await page.getByRole('link',{name:'My Account / Sync',exact:true}).click();
 assert.equal(await phoneWorkspace.getByRole('group',{name:'Review workspace changes',exact:true}).count(),0);
 console.log('Verified full-site opted-in desktop edits reach a reloaded phone after reconnect, independent of the sync panel; no-op navigation spent no full workspace passes.');
 // New records still sync automatically, including spending. Update
 // through the app's local data-change event rather than writing Firestore.
 const ledgerKey='wanderwhiz.trip.v1';
 console.log('firebase-e2e-stage: workspace-spending-favorites');
 const readSpending=p=>p.evaluate(key=>JSON.parse(window.__workspaceFixture().getItem(key)??'{}').expenses??[],ledgerKey);
 const beforeExpenses=await readSpending(desktop);
 const fixtureExpense={id:'synthetic-spending',name:'Osaka transit fixture',amount:550,day,category:'Transport',currency:'JPY'};
 const fixtureFavorite={id:'synthetic-favorite',name:'Osaka gallery fixture',kind:'attraction',address:'',url:null,latitude:null,longitude:null,admission:'unknown',start:null,end:null};
 await phone.evaluate(({key,expense,favorite})=>{
  const ledger=JSON.parse(window.__workspaceFixture().getItem(key)??'{}');
  window.__workspaceFixture().setItem(key,JSON.stringify({...ledger,expenses:[...(ledger.expenses??[]),expense],saved:[...(ledger.saved??[]),favorite]}));
  window.dispatchEvent(new Event('wander-device-travel-data-changed'));
 },{key:ledgerKey,expense:fixtureExpense,favorite:fixtureFavorite});
 await desktop.waitForFunction(({key,id})=>JSON.parse(window.__workspaceFixture().getItem(key)??'{}').expenses?.some(row=>row.id===id),{key:ledgerKey,id:fixtureExpense.id});
 assert.deepEqual(await readSpending(desktop),[...beforeExpenses,fixtureExpense]);
 await desktop.waitForFunction(({key,id})=>JSON.parse(window.__workspaceFixture().getItem(key)??'{}').saved?.some(row=>row.id===id),{key:ledgerKey,id:fixtureFavorite.id});
 const copiedFavorite=await desktop.evaluate(({key,id})=>JSON.parse(window.__workspaceFixture().getItem(key)??'{}').saved.find(row=>row.id===id),{key:ledgerKey,id:fixtureFavorite.id});
 assert.deepEqual(copiedFavorite,fixtureFavorite);
 console.log("Verified favorite and expense records sync together across two isolated profiles.");
 // The stay extension uses the same account revision and background opt-in,
 // but is separate from the legacy workspace-record query.
 const verifiedFixture=await auth('signInWithPassword',{email,password,returnSecureToken:true});
 const stayKey='wander.trip.stays.v1.user:'+encodeURIComponent(verifiedFixture.localId)+':shared';
 const stayFixture={schema:2,kind:'wanderwhiz-accommodation',tripId:'shared',stays:[{
  id:'fixture-hotel',name:'Fixture Osaka hotel',checkIn:day,checkOut:'2026-12-16',
  point:{name:'Fixture Osaka hotel',latitude:34.6937,longitude:135.5023,confirmation:'user-confirmed'},estimate:null
 }],dayChoices:{[day]:{return:null},'2026-12-13':{start:'fixture-hotel',return:'fixture-hotel'}}};
 console.log('firebase-e2e-stage: workspace-accommodation');
 const accommodationRead=p=>p.evaluate(k=>JSON.parse(window.__workspaceFixture().getItem(k)??'null'),stayKey);
 await phone.context().setOffline(true);
 await phone.evaluate(({k,value})=>{
  window.__workspaceFixture().setItem(k,JSON.stringify(value));
  window.dispatchEvent(new Event('wander-trip-stays-changed'));
 },{k:stayKey,value:stayFixture});
 assert.equal(await accommodationRead(desktop),null,'offline accommodation edits must not appear on a second device prematurely');
 await phone.context().setOffline(false);
 await desktop.waitForFunction(k=>JSON.parse(window.__workspaceFixture().getItem(k)??'null')?.stays?.[0]?.id==='fixture-hotel',stayKey);
 assert.deepEqual(await accommodationRead(desktop),stayFixture);
 // A second browser's accommodation update reaches the first browser, including choices.
 const stayEdited={...stayFixture,dayChoices:{...stayFixture.dayChoices,'2026-12-13':{start:null,return:'fixture-hotel'}}};
 await desktop.evaluate(({k,value})=>{
  window.__workspaceFixture().setItem(k,JSON.stringify(value));
  window.dispatchEvent(new Event('wander-trip-stays-changed'));
 },{k:stayKey,value:stayEdited});
 await phone.waitForFunction(k=>JSON.parse(window.__workspaceFixture().getItem(k)??'null')?.dayChoices?.['2026-12-13']?.start===null,stayKey);
 assert.deepEqual(await accommodationRead(phone),stayEdited);
 await inspectJourneys(desktop,async view=>{
  await view.goto(origin+'/trip/pip/shared');
  await view.getByText('Fixture Osaka hotel',{exact:false}).first().waitFor();
 });
 console.log('Verified account-scoped accommodation and custom day choices sync both ways after offline reconnect, via emulator workspace extension.');
 // Actual browser review: an offline deletion must not orphan the other
 // device's edited accommodation. A single choice retains both records.
 console.log('firebase-e2e-stage: workspace-trip-deletion-conflict');
 const tripBeforeDeletion=JSON.parse(await read(phone)).find(row=>row.id==='shared');
 const cloudVersionBeforeConflict=await deskWorkspace.getByText(/Account workspace version /).innerText();
 await phone.context().setOffline(true);
 await phone.evaluate(({tripKey,stayKey})=>{
  window.__workspaceFixture().setItem(tripKey,JSON.stringify(JSON.parse(window.__workspaceFixture().getItem(tripKey)).filter(row=>row.id!=='shared')));
  window.__workspaceFixture().removeItem(stayKey);
  window.dispatchEvent(new Event('wander:itineraries-changed'));
  window.dispatchEvent(new Event('wander-trip-stays-changed'));
 },{tripKey:key,stayKey});
 const conflictHotel={...stayEdited,stays:[{...stayEdited.stays[0],name:'Fixture hotel edited while offline'}]};
 await desktop.evaluate(({k,value})=>{
  window.__workspaceFixture().setItem(k,JSON.stringify(value));
  window.dispatchEvent(new Event('wander-trip-stays-changed'));
 },{k:stayKey,value:conflictHotel});
 await desktop.waitForFunction(before=>[...document.querySelectorAll('[role=status]')].some(el=>el.textContent?.startsWith('Account workspace version ')&&el.textContent!==before),cloudVersionBeforeConflict);
 await phone.context().setOffline(false);
 await phoneWorkspace.getByText(/Sync paused. Review conflicting edits or removals/).waitFor();
 const related=phoneWorkspace.getByLabel(/Choose a version for trip and accommodation/);
 assert.equal(await related.count(),1);
 assert.equal(await accommodationRead(phone),null);
 assert.deepEqual(await accommodationRead(desktop),conflictHotel);
 await related.selectOption('cloud');
 await phoneWorkspace.getByRole('button',{name:'Download a device copy',exact:true}).click();
 await phoneWorkspace.getByText('Device copy downloaded.',{exact:false}).waitFor();
 await phoneWorkspace.getByRole('button',{name:'Confirm workspace changes',exact:true}).click();
 await phoneWorkspace.getByText(/Workspace saved\. Other connected devices/).waitFor();
 assert.equal(JSON.parse(await read(phone)).find(row=>row.id==='shared')?.id,tripBeforeDeletion.id);
 assert.deepEqual(await accommodationRead(phone),conflictHotel);
 assert.equal((await readSpending(phone)).some(row=>row.id===fixtureExpense.id),true);
 await phoneWorkspace.getByRole('checkbox',{name:/Sync new records/}).check();
 await desktop.evaluate(({k,value})=>{
  window.__workspaceFixture().setItem(k,JSON.stringify(value));
  window.dispatchEvent(new Event('wander-trip-stays-changed'));
 },{k:stayKey,value:stayEdited});
 await phone.waitForFunction(k=>JSON.parse(window.__workspaceFixture().getItem(k)??'null')?.stays?.[0]?.name==='Fixture Osaka hotel',stayKey);
 assert.deepEqual(await accommodationRead(phone),stayEdited);
 console.log('Verified offline trip deletion versus edited lodging pauses and restores a single consistent trip-and-stay version without changing payment records.');
 // Even a one-sided removal must never be applied by the opted-in path.
 await phone.evaluate(({key,id})=>{
  const ledger=JSON.parse(window.__workspaceFixture().getItem(key));
  window.__fixtureLedgerBeforeRemoval=window.__workspaceFixture().getItem(key);
  ledger.expenses=ledger.expenses.filter(row=>row.id!==id);
  window.__workspaceFixture().setItem(key,JSON.stringify(ledger));
  window.dispatchEvent(new Event('wander-device-travel-data-changed'));
 },{key:ledgerKey,id:fixtureExpense.id});
 await phoneWorkspace.getByText(/Sync paused. Review conflicting edits or removals/).waitFor();
 assert.ok((await readSpending(desktop)).some(row=>row.id===fixtureExpense.id));
 await phoneWorkspace.getByRole('button',{name:'Cancel',exact:true}).click();
 await phone.evaluate(key=>{
  window.__workspaceFixture().setItem(key,window.__fixtureLedgerBeforeRemoval);
  delete window.__fixtureLedgerBeforeRemoval;
 },ledgerKey);
 console.log('Verified a removal pauses sync without deleting the other device record.');
 console.log('Verified that replacing an existing trip requires a review and fresh recoverable copy.');
 await deskWorkspace.getByRole('checkbox',{name:/Sync new records/}).uncheck();
 await phoneWorkspace.getByRole('checkbox',{name:/Sync new records/}).uncheck();
 // Reload drops the previous merge base, as on a newly connected browser session.
 // A differing phone record then needs review. Choosing all cloud versions is a
 // no-op in Firestore, but still attempts to copy the snapshot onto the phone.
 const rename=async(p,id,name)=>p.evaluate(({key,id,name})=>{
  const values=JSON.parse(window.__workspaceFixture().getItem(key));
  window.__workspaceFixture().setItem(key,JSON.stringify(values.map(v=>v.id===id?{...v,name}:v)));
 },{key,id,name});
 await rename(phone,'shared','Unpublished phone edit');
 console.log('firebase-e2e-stage: workspace-stale-selection');
 const beforeStale=await read(phone);
 await phone.reload();
 const staleWorkspace=await openWorkspace(phone);
 const staleConflict=staleWorkspace.getByLabel(/Choose a version for trip plan/);
 await staleConflict.selectOption('cloud');
 await staleWorkspace.getByRole('button',{name:'Download a device copy',exact:true}).click();
 await staleWorkspace.getByText('Device copy downloaded.',{exact:false}).waitFor();
 await rename(desktop,'desktop','Desktop saved after phone review');
 await deskWorkspace.getByRole('button',{name:'Review device and cloud',exact:true}).click();
 await deskWorkspace.getByRole('button',{name:'Confirm workspace changes',exact:true}).click();
 await deskWorkspace.getByText(/Workspace saved\. Other connected devices/).waitFor();
 await staleWorkspace.getByRole('button',{name:'Confirm workspace changes',exact:true}).click();
 await staleWorkspace.getByText(/Your cloud workspace changed on another device/).waitFor();
 assert.equal(await read(phone),beforeStale,'a stale cloud selection must not change this device');
 await staleWorkspace.getByRole('button',{name:'Cancel',exact:true}).click();
 console.log('Verified stale cloud-only confirmation cannot overwrite unsynced browser edits.');
 // Switch to a second verified fixture account in the same browser. No external email.
 console.log('firebase-e2e-stage: workspace-account-switch-setup');
 const otherEmail='switch-'+randomUUID()+'@example.invalid';
 const other=await auth('signUp',{email:otherEmail,password,returnSecureToken:true});
 await auth('sendOobCode',{requestType:'VERIFY_EMAIL',idToken:other.idToken});
 const switchDelivery=await fetch(authUrl+'/emulator/v1/projects/'+project+'/oobCodes');
 assert.equal(switchDelivery.status,200);
 const switchCode=(await switchDelivery.json()).oobCodes?.find(r=>r.email===otherEmail&&r.requestType==='VERIFY_EMAIL')?.oobCode;
 assert.ok(switchCode);
 await auth('update',{oobCode:switchCode});
 const pref='wander.workspace-background.v1';
 await deskWorkspace.getByRole('checkbox',{name:/Sync new records/}).check();
 await desktop.waitForFunction(k=>typeof JSON.parse(window.__workspaceFixture().getItem(k)??'null')?.headStamp==='string',pref);
 // Reproduce the observable edge of a workspace erased/recreated with the
 // same revision while a device is offline. Only the loopback emulator's
 // synthetic root timestamp is altered by its admin fixture endpoint; no
 // cloud data or real user credentials are used. No trip rows are changed.
 const previousVersion=await desktop.evaluate(k=>JSON.parse(window.__workspaceFixture().getItem(k)),pref);
 const sameVersionLocal=await read(desktop);
 await desktop.context().setOffline(true);
 const rootUrl='http://'+firestoreHost+'/v1/projects/'+project+'/databases/(default)/documents/wanderTravelWorkspace/'+encodeURIComponent(verifiedFixture.localId)+'?updateMask.fieldPaths=updatedAt';
 const recreated=await fetch(rootUrl,{method:'PATCH',headers:{authorization:'Bearer owner','content-type':'application/json'},body:JSON.stringify({fields:{updatedAt:{timestampValue:new Date().toISOString()}}})});
 assert.equal(recreated.status,200,'Local emulator-only same-number root fixture');
 assert.equal(Number((await recreated.json()).fields.revision.integerValue),previousVersion.revision);
 await desktop.context().setOffline(false);
 await deskWorkspace.getByText(/The cloud workspace was removed or reset/).waitFor();
 await desktop.waitForFunction(k=>window.__workspaceFixture().getItem(k)===null,pref);
 assert.equal(await read(desktop),sameVersionLocal,'same-number replacement must pause without overwriting local data');
 // Explicitly review the unchanged fixture data and resume to continue the
 // ordinary account-switch and erasure cases below.
 await deskWorkspace.getByRole('button',{name:'Review device and cloud',exact:true}).click();
 await deskWorkspace.getByRole('button',{name:'Confirm workspace changes',exact:true}).click();
 await deskWorkspace.getByText(/Workspace saved\. Other connected devices/).waitFor();
 await deskWorkspace.getByRole('checkbox',{name:/Sync new records/}).check();
 await desktop.waitForFunction(k=>typeof JSON.parse(window.__workspaceFixture().getItem(k)??'null')?.headStamp==='string',pref);
 console.log('Verified reconnect pauses a same-number workspace with a different server timestamp and leaves local records unchanged.');
 console.log('firebase-e2e-stage: workspace-account-switch');
 const switchLocal=await read(desktop);
 const switchIdentity=async address=>{
  await desktop.getByRole('button',{name:'Sign out',exact:true}).click();
  await desktop.waitForFunction(()=>window.__workspaceFixture().ownerId===null);
  await desktop.waitForFunction(k=>window.__workspaceFixture().getItem(k)===null,pref);
  const open=desktop.getByRole('button',{name:'Sign in to manage backups',exact:true});
  if(await open.isVisible())await open.click();
  await desktop.getByLabel('Email',{exact:true}).fill(address);
  await desktop.getByLabel('Password',{exact:true}).fill(password);
  await desktop.getByRole('button',{name:'Sign in',exact:true}).click();
  await desktop.getByText('Signed in · email verified',{exact:true}).waitFor();
  assert.equal(await desktop.evaluate(k=>window.__workspaceFixture().getItem(k),pref),null);
  assert.equal(await read(desktop),address===email?switchLocal:'[]');
 };
 await switchIdentity(otherEmail);
 const otherWorkspace=await openWorkspace(desktop);
 await otherWorkspace.getByText(/Cloud: 0 records\. Nothing changes until you confirm\./).waitFor();
 const otherStay=otherWorkspace.getByText(/accommodation record/);
 assert.equal(await otherStay.count(),0,'other account review must not expose previous account accommodation');
 // Existing physical local key remains for the original owner, but scoped app access refuses it.
 assert.deepEqual(await desktop.evaluate(k=>JSON.parse(localStorage.getItem(k)??'null'),stayKey),stayEdited);
 assert.equal(await desktop.evaluate(k=>{try{window.__workspaceFixture().getItem(k);return false;}catch{return true;}},stayKey),true);
 await inspectJourneys(desktop,async view=>{
  await view.goto(origin+'/trip/pip/shared');
  await view.getByRole('link',{name:'My Journeys',exact:true}).waitFor();
  assert.equal(await view.getByRole('heading',{name:'Phone edit',exact:false,includeHidden:true}).count(),0);
  assert.equal(await view.getByText('Fixture Osaka hotel',{exact:false}).count(),0);
 });
 await otherWorkspace.getByRole('button',{name:'Cancel',exact:true}).click();
 assert.equal(await read(desktop),'[]');
 await switchIdentity(email);
 const originalWorkspace=await openWorkspace(desktop);
 await originalWorkspace.getByText(/Cloud: [1-9]\d* records\. Nothing changes until you confirm\./).waitFor();
 await originalWorkspace.getByRole('button',{name:'Cancel',exact:true}).click();
 assert.deepEqual(await accommodationRead(desktop),stayEdited);
 console.log('Verified same-browser Firebase account switching does not inherit cloud records or background opt-in.');
 console.log('firebase-e2e-stage: erasure');
 await staleWorkspace.getByText('Manage account data',{exact:true}).click();
 await staleWorkspace.getByRole('button',{name:'Delete account and cloud copies',exact:true}).click();
 await staleWorkspace.getByLabel('Type DELETE ACCOUNT',{exact:true}).fill('DELETE ACCOUNT');
 await staleWorkspace.getByLabel('Account password',{exact:true}).fill(password);
 const deleteButton=staleWorkspace.getByRole('button',{name:'Confirm deletion',exact:true});assert.equal(await deleteButton.isEnabled(),false,'Deletion requires private recovery review');
 const [recoveryDownload]=await Promise.all([phone.waitForEvent('download'),staleWorkspace.getByRole('button',{name:'Download private recovery before account deletion',exact:true}).click()]);
 const recoveryPath=await recoveryDownload.path();assert.ok(recoveryPath);const recoveryContent=await readFile(recoveryPath,'utf8');assert.match(recoveryContent,/wanderwhiz-private-workspace/);assert.match(recoveryContent,/desktop/);
 await staleWorkspace.getByRole('checkbox',{name:/I have saved the private recovery file/}).check();
 await deleteButton.click();
 // Reloading the #trip-sync deep link may leave the sign-in form open on logout.
 // Either signed-out entry is valid; verify account removal against local Auth as well.
 const backupPanel=phone.getByRole('region',{name:'Trip sync',exact:true});
 const signedOut=backupPanel.getByRole('button',{name:'Sign in to manage backups',exact:true})
  .or(backupPanel.getByRole('button',{name:'Sign in',exact:true}));
 await signedOut.waitFor();
 const retry=await fetch(authUrl+'/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fixture',{
  method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({email,password,returnSecureToken:true}),
 });
 assert.equal(retry.status,400,'The removed fixture account must no longer accept its original password.');
 assert.match((await retry.json()).error?.message??'',/EMAIL_NOT_FOUND|INVALID_LOGIN_CREDENTIALS/);
 assert.deepEqual(JSON.parse(await read(phone)),[],'Deleted account must not expose its previous private plans in guest mode');
 await phone.goto(origin+'/privacy');await phone.getByText('Private recovery archive',{exact:true}).click();
 await phone.getByLabel('Choose private recovery file').setInputFiles({name:'wanderwhiz-private-recovery.json',mimeType:'application/json',buffer:Buffer.from(recoveryContent)});
 await phone.getByRole('checkbox',{name:/I own these records/}).check();await phone.getByRole('button',{name:'Confirm private recovery',exact:true}).click();await phone.waitForFunction(()=>JSON.parse(window.__workspaceFixture().getItem('wander.pip.itineraries.v1')??'[]').some(row=>row.id==='desktop'));
 console.log('Verified workspace: manual migration, conflict recovery, opt-in live updates, account erasure and retained local records.');
}catch(error){
 // Emit only a fixed class and the synthetic test source line, never an
 // exception message, user content, email, account ID, credential or request.
 const location=/device-copy\.e2e\.mjs:(\d+):(\d+)/.exec(String(error?.stack??''));
 console.log('firebase-e2e-failure: '+(error?.name==='TimeoutError'?'timeout':error?.name==='AssertionError'?'assertion':'unexpected')+(location?' line '+location[1]+':'+location[2]:''));
 throw error;
}finally{
 await browser?.close();
 server?.close();
 await rm(out,{recursive:true,force:true});
}
