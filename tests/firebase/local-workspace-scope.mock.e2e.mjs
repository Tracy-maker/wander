/** Isolated UI fixture: mock Auth/Firestore only. Not real Firebase rule evidence. */
import assert from 'node:assert/strict';import {createServer} from 'node:http';import {mkdtemp,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {resolve,sep,extname} from 'node:path';import {build} from 'vite';import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
Object.assign(process.env,{REACT_APP_TRIP_SYNC_ENABLED:'true',REACT_APP_TRIP_WORKSPACE_ENABLED:'true',REACT_APP_FIREBASE_API_KEY:'fixture-not-real',REACT_APP_FIREBASE_AUTH_DOMAIN:'fixture.invalid',REACT_APP_FIREBASE_PROJECT_ID:'demo-wander-scope',REACT_APP_FIREBASE_APP_ID:'mock-browser-fixture'});
const authModule=`const listeners=new Set(),before=new Set();const user=uid=>uid?{uid,emailVerified:true,providerData:[{providerId:'password'}],getIdTokenResult:async()=>({signInProvider:'password',claims:{email_verified:true}})}:null;
export const fixtureAuth={currentUser:user(sessionStorage.getItem('__fixtureUid')),authStateReady:async()=>{}};
window.__fixtureSwitch=async uid=>{const next=user(uid);for(const callback of [...before])await callback(next);fixtureAuth.currentUser=next;if(uid)sessionStorage.setItem('__fixtureUid',uid);else sessionStorage.removeItem('__fixtureUid');for(const callback of [...listeners])callback(next);};
export const getAuth=()=>fixtureAuth,onIdTokenChanged=(_auth,callback,onError)=>{window.__fixtureAuthSubscriptions=(window.__fixtureAuthSubscriptions??0)+1;listeners.add(callback);queueMicrotask(()=>{if(!listeners.has(callback))return;if(sessionStorage.getItem('__fixtureFailAuth')){onError?.(Error('Fixture identity unavailable'));return;}if(!sessionStorage.getItem('__fixtureHoldAuth'))callback(fixtureAuth.currentUser);});return ()=>listeners.delete(callback);};export const beforeAuthStateChanged=(_auth,callback)=>{before.add(callback);return ()=>before.delete(callback);};export const signOut=()=>window.__fixtureSwitch(null);export const createUserWithEmailAndPassword=async()=>{throw Error('Fixture only')},signInWithEmailAndPassword=async()=>{throw Error('Fixture only')},reload=async()=>{},sendEmailVerification=async()=>{},sendPasswordResetEmail=async()=>{},deleteUser=async()=>{},reauthenticateWithCredential=async()=>{},EmailAuthProvider={credential:()=>({})};`;
const firestoreModule=`const snapshot={exists:()=>false,data:()=>undefined,metadata:{fromCache:false,hasPendingWrites:false},docs:[],empty:true};export const getFirestore=()=>{window.__fixtureFirestoreCalls=(window.__fixtureFirestoreCalls??0)+1;return {};},doc=(...p)=>p,collection=(...p)=>p,query=(...p)=>p,limit=n=>n,getDocFromServer=async()=>snapshot,getDocFromCache=async()=>snapshot,getDocsFromServer=async()=>snapshot,serverTimestamp=()=>null,onSnapshot=(...args)=>{const callback=args.find(x=>typeof x==='function');queueMicrotask(()=>callback?.(snapshot));return ()=>{};},runTransaction=async()=>{throw Error('No cloud writes in this fixture');};export class Timestamp {static now(){return new Timestamp()}}`;
const dir=await mkdtemp(resolve(tmpdir(),'wander-scope-ui-'));let server,browser;
try{
 await build({build:{outDir:dir,emptyOutDir:true},plugins:[{name:'scope-auth-mock-fixture',enforce:'pre',resolveId(id){if(id==='firebase/auth')return '\0fixture-auth';if(id==='firebase/firestore')return '\0fixture-firestore';},load(id){if(id==='\0fixture-auth')return authModule;if(id==='\0fixture-firestore')return firestoreModule;},transform(code,id){if(id.replaceAll('\\','/').endsWith('/src/firebase.ts'))return `import {fixtureAuth} from 'firebase/auth';import {workspaceLocalStorage} from './utils/deviceWorkspaceScope';export const auth=fixtureAuth;export const firebaseConfigured=true;export default {name:'fixture'};window.__workspaceFixture=()=>workspaceLocalStorage();`;}}]});
 const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'};
 server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://127.0.0.1').pathname;if(path.startsWith('/api/')){res.writeHead(503,{'Content-Type':'application/json'});res.end('{"message":"fixture only"}');return;}let f=resolve(dir,'.'+path);if(!f.startsWith(dir+sep)||!extname(f))f=resolve(dir,'index.html');const bytes=await readFile(f);res.writeHead(200,{'Content-Type':mime[extname(f)]??'application/octet-stream'});res.end(bytes);}catch{res.writeHead(404);res.end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch(process.env.WANDER_TEST_CHROMIUM?{executablePath:process.env.WANDER_TEST_CHROMIUM,args:['--no-sandbox']}:{}) ;
 const tripKey='wander.pip.itineraries.v1',ledger='wanderwhiz.trip.v1',trip={id:'legacy',name:'Guest legacy trip',destination:'Osaka',startDate:'2030-01-01',currency:'JPY',budget:1000,days:[{id:'d1',items:[]}]};
 // Hold the identity callback only in the test fixture, so the actual
 // opening screen can be exercised without a real Firebase request.
 for(const [width,reducedMotion,height=850] of [[320,'reduce'],[390,'no-preference'],[1440,'no-preference'],[1366,'reduce',620],[844,'reduce',390]]){
  const ctx=await browser.newContext({viewport:{width,height},reducedMotion});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await ctx.addInitScript(()=>sessionStorage.setItem('__fixtureHoldAuth','1'));
  const page=await ctx.newPage();await page.goto(origin+'/trip');
  const opening=page.locator('main[data-ww-route-loading]').filter({has:page.getByRole('heading',{name:'Opening WanderWhiz…',exact:true})});
  await opening.waitFor();assert.equal(await page.getByRole('navigation').count(),0);
  assert.equal(await opening.locator('svg[aria-hidden="true"]').count(),1);
  assert.equal(await opening.locator('animate,animateTransform').count(),reducedMotion==='reduce'?0:2);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  const coverage=await opening.evaluate(el=>{const r=el.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:innerWidth,height:innerHeight,background:getComputedStyle(el).backgroundColor};});
  assert.ok(coverage.left<=.5&&coverage.top<=.5&&coverage.right>=coverage.width-.5&&coverage.bottom>=coverage.height-.5,'The opening background must reach every viewport edge');
  assert.notEqual(coverage.background,'rgba(0, 0, 0, 0)');
  if(reducedMotion==='no-preference'){
   const pipFlight=opening.locator('animateTransform[type="translate"]');
   assert.equal(await opening.locator('animateTransform[type="rotate"]').count(),0);
   assert.equal(await pipFlight.evaluate(el=>el.getAttribute('repeatCount')),'indefinite');
   await pipFlight.evaluate(async el=>{const group=el.parentElement;const initial=group.transform.animVal.getItem(0).matrix.f;await new Promise(resolve=>setTimeout(resolve,450));if(group.transform.animVal.getItem(0).matrix.f===initial)throw Error('Pip animation did not move');});
  }
  if(process.env.WANDER_OPENING_SCREENSHOTS)await page.screenshot({path:process.env.WANDER_OPENING_SCREENSHOTS+'/opening-'+width+'.png'});
  await page.waitForFunction(()=>typeof window.__fixtureSwitch==='function');
  await page.evaluate(()=>window.__fixtureSwitch(null));
  await page.getByRole('heading',{name:'My Trip',exact:true}).waitFor();
  assert.equal(await opening.count(),0);
  console.log('PASS startup illustration, '+width+'px, '+reducedMotion+', immediate identity release');await ctx.close();
 }
 for(const width of [360,1280]){
  const ctx=await browser.newContext({viewport:{width,height:850},reducedMotion:'reduce'});let external=0;await ctx.route('**/*',r=>{if(new URL(r.request().url()).origin!==origin){external++;return r.abort();}return r.continue();});
  await ctx.addInitScript(({tripKey,ledger,trip})=>{if(sessionStorage.getItem('__archiveFixtureSeeded'))return;sessionStorage.setItem('__archiveFixtureSeeded','1');if(localStorage.getItem(tripKey)===null)localStorage.setItem(tripKey,JSON.stringify([trip]));if(localStorage.getItem(ledger)===null)localStorage.setItem(ledger,JSON.stringify({currency:'JPY',expenses:[{id:'guest-expense',name:'Guest coffee',category:'Food',amount:300,currency:'JPY',day:'2030-01-01'}]}));},{tripKey,ledger,trip});
  const page=await ctx.newPage();page.on('pageerror',e=>console.log('UI fixture pageerror',e.message));await page.goto(origin+'/trip');
  await page.getByRole('heading',{name:'Guest legacy trip',exact:true}).waitFor();
  await page.evaluate(()=>window.__fixtureSwitch('A'));
  await page.waitForFunction(()=>window.__workspaceFixture().ownerId==='A');
  await page.getByRole('heading',{name:'My Trip',exact:true}).waitFor();assert.equal(await page.getByRole('heading',{name:'Guest legacy trip',exact:true}).count(),0);
  await page.getByRole('link',{name:'My Account / Sync',exact:true}).click();
  await page.getByRole('button',{name:'Review older records',exact:true}).click();
  const moves=width===360;const confirm=page.getByRole('button',{name:moves?'Move to private archive and import':'Copy reviewed records (keep guest copy)',exact:true});assert.equal(await confirm.isEnabled(),false);
  await page.getByRole('checkbox',{name:/I confirm these records belong to me/}).check();await confirm.click();
  await page.getByText(moves?/Original records archived privately/:/Reviewed records copied/).waitFor();
  assert.equal(await page.evaluate(()=>window.__workspaceFixture().getItem('wander.workspace.private-archive.v1')!==null),moves);
  if(moves){
   const workspace=page.getByRole('region',{name:'Travel workspace',exact:true});await workspace.getByRole('button',{name:'Open workspace',exact:true}).click();
   await workspace.getByText('Manage account data',{exact:true}).click();await workspace.getByRole('button',{name:'Delete account and cloud copies',exact:true}).click();
   await workspace.getByLabel('Type DELETE ACCOUNT',{exact:true}).fill('DELETE ACCOUNT');await workspace.getByLabel('Account password',{exact:true}).fill('fixture-password');
   const deleteButton=workspace.getByRole('button',{name:'Confirm deletion',exact:true});assert.equal(await deleteButton.isEnabled(),false);
   const [download]=await Promise.all([page.waitForEvent('download'),workspace.getByRole('button',{name:'Download private recovery before account deletion',exact:true}).click()]);
   const file=await readFile(await download.path(),'utf8');assert.match(file,/wanderwhiz-private-workspace/);assert.match(file,/Guest legacy trip/);
   assert.equal(await deleteButton.isEnabled(),false);await workspace.getByRole('checkbox',{name:/I have saved the private recovery file/}).check();assert.equal(await deleteButton.isEnabled(),true);
   await workspace.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(await page.evaluate(()=>window.__workspaceFixture().ownerId),'A');
   console.log('PASS mock account erasure recovery file gate, download and cancellation; no cloud deletion executed');
  }
  await page.getByRole('link',{name:'My Journeys',exact:true}).click();await page.getByRole('heading',{name:'Guest legacy trip',exact:true}).waitFor();
  // Synthetic private record in account A; capture A handle before switching.
  await page.evaluate(({tripKey,ledger,trip})=>{window.__staleScope=window.__workspaceFixture();window.__staleScope.setItem(tripKey,JSON.stringify([{...trip,name:'Private A plan'}]));window.__staleScope.setItem(ledger,JSON.stringify({currency:'JPY',expenses:[{id:'a-expense',name:'Private A expense',amount:500,currency:'JPY',category:'Food',day:'2030-01-01'}]}));window.dispatchEvent(new Event('wander-workspace-applied'));},{tripKey,ledger,trip});
  await page.reload();await page.getByRole('heading',{name:'Private A plan',exact:true}).waitFor();
  await page.evaluate(()=>{window.__staleScope=window.__workspaceFixture();return window.__fixtureSwitch('B');});await page.waitForFunction(()=>window.__workspaceFixture().ownerId==='B');await page.getByRole('heading',{name:'My Trip',exact:true}).waitFor();assert.equal(await page.getByRole('heading',{name:'Private A plan',exact:true}).count(),0);
  assert.equal(await page.evaluate(tripKey=>window.__workspaceFixture().getItem(tripKey),tripKey),null);assert.equal(await page.evaluate(tripKey=>{try{window.__staleScope.setItem(tripKey,'stale');return false;}catch{return true;}},tripKey),true);
  await page.evaluate(({tripKey,trip})=>window.__workspaceFixture().setItem(tripKey,JSON.stringify([{...trip,name:'Private B plan'}])),{tripKey,trip});await page.reload();await page.getByRole('heading',{name:'Private B plan',exact:true}).waitFor();
  await page.evaluate(()=>window.__fixtureSwitch('A'));await page.getByRole('heading',{name:'Private A plan',exact:true}).waitFor();assert.equal(await page.getByRole('heading',{name:'Private B plan',exact:true}).count(),0);
  await page.getByRole('link',{name:'My Account / Sync',exact:true}).click();await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.waitForFunction(()=>window.__workspaceFixture().ownerId===null);
  await page.getByRole('link',{name:'My Journeys',exact:true}).click();if(moves){assert.equal(await page.getByRole('heading',{name:'Guest legacy trip',exact:true}).count(),0);assert.equal(await page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1')),null);}else await page.getByRole('heading',{name:'Guest legacy trip',exact:true}).waitFor();assert.equal(await page.getByRole('heading',{name:'Private A plan',exact:true}).count(),0);
  assert.equal(external,0,'No external routes to auth/providers');console.log('PASS mock auth built UI guest->A reviewed archive move/copy->B->A->guest, stale async write rejection and consent-dependent guest visibility at',width);await ctx.close();

 }
 {
  const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});let outside=0;
  await ctx.route('**/*',r=>{if(new URL(r.request().url()).origin!==origin){outside++;return r.abort();}return r.continue();});
  await ctx.addInitScript(({tripKey,trip})=>{if(localStorage.getItem('__tempFixtureSeed'))return;localStorage.setItem('__tempFixtureSeed','1');
   sessionStorage.setItem('__fixtureUid','A');sessionStorage.setItem('__fixtureHoldAuth','1');localStorage.setItem(tripKey,JSON.stringify([{...trip,name:'Hidden legacy guest'}]));localStorage.setItem('wander.private-workspace.v1.A.'+tripKey,JSON.stringify([{...trip,name:'Hidden account A'}]));
  },{tripKey,trip});
  const page=await ctx.newPage();page.setDefaultTimeout(12000);page.on('pageerror',e=>console.log('temp fixture pageerror',e.message));await page.goto(origin+'/trip');
  await page.getByRole('button',{name:'Continue without account',exact:true}).waitFor({timeout:12000});
  await page.getByRole('button',{name:'Continue without account',exact:true}).click();await page.getByRole('heading',{name:'My Trip',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.__workspaceFixture().temporary),true);console.log('temp stage: explicit fallback entered');
  assert.equal(await page.getByRole('heading',{name:'Hidden legacy guest',exact:true}).count(),0);assert.equal(await page.getByRole('heading',{name:'Hidden account A',exact:true}).count(),0);
  await page.getByRole('link',{name:'My Account / Sync',exact:true}).click();
  await page.getByRole('heading',{name:'Account / Sync unavailable in temporary workspace',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Sign in to manage backups',exact:true}).count(),0);assert.equal(await page.getByRole('region',{name:'Travel workspace',exact:true}).count(),0);assert.equal(await page.evaluate(()=>window.__fixtureAuthSubscriptions??0),1);assert.equal(await page.evaluate(()=>window.__fixtureFirestoreCalls??0),0);
  await page.evaluate(()=>window.__fixtureSwitch('B'));assert.equal(await page.evaluate(()=>window.__workspaceFixture().temporary),true);
  await page.getByRole('link',{name:'My Journeys',exact:true}).click();await page.getByRole('link',{name:'Make a trip',exact:true}).click();
  const form=page.getByRole('form',{name:'Create a starter itinerary',exact:true});await form.getByText('Optional trip details',{exact:true}).click();await form.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');await form.getByLabel('Destination',{exact:true}).fill('Tokyo');
  await form.getByRole('button',{name:'Review trip',exact:true}).click();await page.getByRole('button',{name:'Save to My Trip',exact:true}).click();
  await page.waitForURL('**/trip/pip/*');console.log('temp stage: manual trip saved');assert.match(await page.evaluate(k=>window.__workspaceFixture().getItem(k),tripKey),/Tokyo/);
  await page.reload();await page.getByRole('heading',{name:/Tokyo adventure/}).first().waitFor();
  await page.goto(origin+'/weather');await page.getByRole('complementary',{name:'Temporary workspace',exact:true}).waitFor();await page.getByRole('heading',{name:'Weather',exact:true}).waitFor();console.log('temp stage: public weather rendered');
  await page.goto(origin+'/attractions');await page.getByRole('heading',{name:'Explore',exact:true}).waitFor();console.log('temp stage: public Explore rendered');
  await page.goto(origin+'/privacy');await page.getByRole('button',{name:'Download full temporary recovery',exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.__fixtureAuthSubscriptions??0),0);assert.equal(await page.evaluate(()=>window.__fixtureFirestoreCalls??0),0);
  assert.equal(await page.getByRole('button',{name:'Clear travel data on this device',exact:true}).count(),0);
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download full temporary recovery',exact:true}).click()]);
  const contents=await readFile(await download.path(),'utf8');assert.match(contents,/Tokyo/);assert.doesNotMatch(contents,/Hidden legacy guest|Hidden account A/);
  // Explicit retry rejoins the authenticated/guest workspace without importing temporary rows.
  await page.evaluate(()=>sessionStorage.removeItem('__fixtureHoldAuth'));
  await page.getByRole('button',{name:'Retry account check',exact:true}).click();
  await page.waitForFunction(()=>typeof window.__workspaceFixture==='function'&&window.__workspaceFixture().temporary===false);await page.goto(origin+'/trip');
  assert.equal(await page.getByRole('heading',{name:/Tokyo adventure/}).count(),0);
  await page.goto(origin+'/privacy');await page.getByText('Recover a separate temporary workspace',{exact:true}).click();await page.getByLabel('Choose a previous temporary workspace').selectOption({label:'Temporary workspace 1'});await page.getByRole('checkbox',{name:/I own the selected earlier temporary records/}).check();await page.getByRole('button',{name:'Open separate temporary workspace',exact:true}).click();
  await page.waitForFunction(()=>typeof window.__workspaceFixture==='function'&&window.__workspaceFixture().temporary===true);await page.goto(origin+'/trip');
  await page.getByRole('heading',{name:/Tokyo adventure/}).first().waitFor();
  console.log('Temporary public requests blocked before external network:',outside);console.log('PASS delayed identity fallback, isolated manual trip, public weather, no account tools, download, explicit retry/reopen, no auto merge');await ctx.close();
 }
 {
  const ctx=await browser.newContext();await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await ctx.addInitScript(({tripKey,trip})=>{sessionStorage.setItem('__fixtureFailAuth','1');localStorage.setItem('wander.temporary-workspace.v1.previous-temp.'+tripKey,JSON.stringify([{...trip,name:'Prior temporary private trip'}]));},{tripKey,trip});
  const page=await ctx.newPage();await page.goto(origin+'/trip');await page.getByRole('heading',{name:'Account identity unavailable',exact:true}).waitFor();
  await page.getByRole('button',{name:'Continue without account',exact:true}).click();
  await page.getByRole('heading',{name:'My Trip',exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.__workspaceFixture().temporary),true);
  assert.equal(await page.evaluate(()=>window.__workspaceFixture().getItem('wander.pip.itineraries.v1')),null);assert.notEqual(await page.evaluate(()=>window.__workspaceFixture().temporaryId),'previous-temp');assert.match(await page.evaluate(k=>localStorage.getItem('wander.temporary-workspace.v1.previous-temp.'+k),tripKey),/Prior temporary private trip/);
  console.log('PASS failed identity is explicit, then temporary workspace opens without guest/UID reads');await ctx.close();
 }
}finally{await browser?.close();await new Promise(r=>server?server.close(r):r());await rm(dir,{recursive:true,force:true});}
