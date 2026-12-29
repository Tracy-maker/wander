import {keepPipDraft,readPipDraft,accountMemoryDraftEntries} from '../src/utils/pipDraftReview.ts';
import {keepRecoveryFileAsArchive,privateArchiveKey,reviewGuestArchive,encodePrivateArchive,moveReviewedGuestOriginals,accountRecoveryArchive,reviewPrivateArchiveRestore,restorePrivateArchive,parsePrivateArchive} from '../src/utils/privateWorkspaceArchive.ts';
import {test} from 'node:test';import assert from 'node:assert/strict';
import {accountErasureFrozen,revokeDepartingWorkspaceSync,savedTemporaryWorkspaceIds,activateTemporaryWorkspace,activateWorkspaceIdentity,beginAccountErasureFreeze,beginWorkspaceIdentity,captureWorkspaceStorage,invalidateWorkspaceIdentity,recoverAccountErasureFreeze} from '../src/utils/deviceWorkspaceScope.ts';
import {copyReviewedLegacyWorkspace,reviewLegacyWorkspace} from '../src/utils/legacyWorkspaceImport.ts';
import {readTripStays,saveTripStays,tripStaysStorageKey} from '../src/utils/stayStorage.ts';
import {readDeviceBackup,encodeDeviceBackup} from '../src/utils/deviceBackup.ts';
import {clearDeviceTravel} from '../src/utils/clearDeviceTravel.ts';
import {starterTripDraftKey,readStarterTripDraft} from '../src/utils/starterTripDraft.ts';
const tripKey='wander.pip.itineraries.v1',ledger='wanderwhiz.trip.v1',draftKey='wander.pip.review-draft.v1.fixture-draft';
const trip={id:'trip1',name:'Guest legacy trip',destination:'Osaka',startDate:'2030-01-01',currency:'JPY',budget:1000,accommodation:'Old free text',days:[{id:'d1',items:[]}]};
const stay={id:'s1',name:'Owner A hotel',checkIn:'2030-01-01',checkOut:'2030-01-03',point:{name:'Hotel A',latitude:34.69,longitude:135.5,confirmation:'user-confirmed' as const},estimate:null,notes:'private fixture'};
const fixture=()=>{let identity:string|null=null;const values=new Map<string,string>();let fail:(key:string)=>boolean=()=>false;
 const raw={get length(){return values.size;},key:(i:number)=>[...values.keys()][i]??null,getItem:(key:string)=>values.get(key)??null,setItem:(k:string,v:string)=>{if(fail(k))throw Error('quota');values.set(k,v);},removeItem:(key:string)=>{values.delete(key);},clear(){values.clear();}} as Storage;
 beginWorkspaceIdentity(()=>identity);const scope=(uid:string|null)=>{identity=uid;activateWorkspaceIdentity(uid);return captureWorkspaceStorage(raw);};
 return {raw,scope,change:(uid:string|null)=>identity=uid,fail:(f:(key:string)=>boolean)=>fail=f};};
test('guest, account A, account B, and sign-out keep separate travel, progress, drafts and day/session records',()=>{
 const f=fixture(),g=f.scope(null);g.setItem(tripKey,'guest');g.setItem(ledger,'guest expense');
 const a=f.scope('A');for(const key of [tripKey,ledger,'wander.trip.lifecycle.v1.trip1',draftKey,'wander.trip.map-city.v1.trip1',starterTripDraftKey])a.setItem(key,'private A');
 const b=f.scope('B');for(const key of [tripKey,ledger,'wander.trip.lifecycle.v1.trip1',draftKey,'wander.trip.map-city.v1.trip1',starterTripDraftKey])assert.equal(b.getItem(key),null);
 b.setItem(ledger,'private B');const guest=f.scope(null);assert.equal(guest.getItem(tripKey),'guest');assert.equal(guest.getItem(ledger),'guest expense');
 assert.equal(f.scope('A').getItem(ledger),'private A');assert.equal(f.scope('B').getItem(ledger),'private B');
});
test('revoked handles reject late reads and writes before auth callback and after return to same identity',()=>{
 const f=fixture(),a=f.scope('A');a.setItem(tripKey,'A');f.change('B');assert.throws(()=>a.getItem(tripKey));assert.throws(()=>a.setItem(tripKey,'stale'));f.scope('B');const returned=f.scope('A');assert.equal(returned.getItem(tripKey),'A');assert.throws(()=>a.setItem(tripKey,'stale old epoch'));
 invalidateWorkspaceIdentity();assert.throws(()=>returned.getItem(tripKey));const pending=captureWorkspaceStorage(f.raw);assert.throws(()=>pending.getItem(tripKey));
});
test('cross-tab events map only active UID and guest cannot list owner accommodation',()=>{
 const f=fixture(),a=f.scope('A');a.setItem(tripKey,'A');assert.ok(saveTripStays(a,trip.id,[stay],{ownerId:'A'}).ok);const physical=f.raw.key(0)!;assert.equal(a.eventKey(physical),tripKey);
 const b=f.scope('B');assert.equal(b.eventKey(physical),undefined);assert.throws(()=>b.getItem(tripStaysStorageKey(trip.id,'A')!));assert.equal(b.length,0);
 const guest=f.scope(null);assert.equal(guest.eventKey(physical),undefined);assert.equal(guest.length,0);
});
test('explicit legacy review/copy preserves all guest original records, owner accommodation and independent B account',()=>{
 const f=fixture(),guest=f.scope(null);guest.setItem(tripKey,JSON.stringify([trip]));guest.setItem(ledger,JSON.stringify({expenses:[{id:'payment',amount:100,category:'Accommodation',currency:'JPY',day:'2030-01-01',name:'Paid'}]}));
 assert.ok(saveTripStays(guest,trip.id,[{...stay,name:'Guest hotel'}]).ok);const guestOriginal=encodeDeviceBackup(readDeviceBackup(guest));
 const a=f.scope('A');assert.equal(a.getItem(tripKey),null);assert.ok(saveTripStays(a,trip.id,[stay],{ownerId:'A'}).ok);const ownerOriginal=a.getItem(tripStaysStorageKey(trip.id,'A')!);
 const review=reviewLegacyWorkspace(f.raw,a);assert.equal(review.retainedOwnerStays,1);assert.ok(review.rows>0);assert.throws(()=>copyReviewedLegacyWorkspace(f.raw,a,review,false));assert.equal(a.getItem(tripKey),null);
 copyReviewedLegacyWorkspace(f.raw,a,review,true);assert.equal(JSON.parse(a.getItem(tripKey)!)[0].id,trip.id);assert.equal(a.getItem(tripStaysStorageKey(trip.id,'A')!),ownerOriginal);assert.equal(readTripStays(a,trip.id,'A').ok,true);
 const b=f.scope('B');assert.equal(b.getItem(tripKey),null);assert.throws(()=>b.getItem(tripStaysStorageKey(trip.id,'A')!));assert.equal(encodeDeviceBackup(readDeviceBackup(f.scope(null))),guestOriginal);
});
test('stale review and nonempty account never overwrite; interrupted import preserves guest originals',()=>{
 const f=fixture(),g=f.scope(null);g.setItem(tripKey,JSON.stringify([trip]));const original=g.getItem(tripKey);let a=f.scope('A');const review=reviewLegacyWorkspace(f.raw,a);f.raw.setItem(tripKey,JSON.stringify([{...trip,name:'Other tab edit'}]));assert.throws(()=>copyReviewedLegacyWorkspace(f.raw,a,review,true));assert.equal(a.getItem(tripKey),null);
 f.raw.setItem(tripKey,original!);a.setItem(tripKey,JSON.stringify([{...trip,name:'Account A new'}]));assert.throws(()=>reviewLegacyWorkspace(f.raw,a));assert.match(a.getItem(tripKey)!,/Account A new/);
 a=f.scope('C');const safe=reviewLegacyWorkspace(f.raw,a);f.fail(key=>key.endsWith(tripKey)&&key.startsWith('wander.private-workspace'));assert.throws(()=>copyReviewedLegacyWorkspace(f.raw,a,safe,true));assert.equal(f.raw.getItem(tripKey),original);assert.equal(a.getItem(tripKey),null);
});
test('account-specific device backup has no other-account or guest records; explicit device clearing removes all scopes only by user action',()=>{
 const f=fixture(),g=f.scope(null);g.setItem(tripKey,JSON.stringify([trip]));const a=f.scope('A');a.setItem(tripKey,JSON.stringify([{...trip,name:'Private A'}]));const b=f.scope('B');b.setItem(tripKey,JSON.stringify([{...trip,name:'Private B'}]));const backup=encodeDeviceBackup(readDeviceBackup(b,'B'));assert.match(backup,/Private B/);assert.doesNotMatch(backup,/Private A|Guest legacy trip/);
 f.scope(null);clearDeviceTravel(f.raw,f.raw);assert.equal(f.raw.length,0);
});

test('explicit archive move preserves exact legacy bytes and locks them from guest or other accounts',()=>{
 const f=fixture(),g=f.scope(null),broken='[{"id":"duplicate"},{"id":"duplicate","secret":"preserve"}]';
 g.setItem(tripKey,broken);g.setItem(draftKey,'raw older draft');
 assert.ok(saveTripStays(g,trip.id,[stay],{ownerId:null}).ok);
 const a=f.scope('A'),review=reviewGuestArchive(f.raw),source=encodePrivateArchive(review);
 assert.throws(()=>moveReviewedGuestOriginals(f.raw,a,review,false));
 moveReviewedGuestOriginals(f.raw,a,review,true);
 assert.equal(a.getItem(privateArchiveKey),source);
 assert.equal(f.scope('B').getItem(privateArchiveKey),null);
 const guest=f.scope(null);assert.equal(guest.getItem(tripKey),null);assert.equal(guest.getItem(draftKey),null);
 assert.equal(f.scope('A').getItem(privateArchiveKey),source);
});
test('stale guest review and failed archive write cannot hide or delete originals',()=>{
 const f=fixture(),g=f.scope(null);g.setItem(tripKey,'original raw');const a=f.scope('A'),review=reviewGuestArchive(f.raw);
 f.raw.setItem(tripKey,'new version');assert.throws(()=>moveReviewedGuestOriginals(f.raw,a,review,true),/changed/);
 const current=reviewGuestArchive(f.raw);f.fail(key=>key.endsWith(privateArchiveKey));
 assert.throws(()=>moveReviewedGuestOriginals(f.raw,a,current,true));assert.equal(f.raw.getItem(tripKey),'new version');
});
test('account deletion recovery includes owner orphan stays, exact raw drafts, archives, excludes guest and other UIDs',()=>{
 const f=fixture(),g=f.scope(null);g.setItem(tripKey,'guest private');
 const b=f.scope('B');b.setItem(tripKey,'B private');
 const a=f.scope('A');a.setItem(tripKey,'A raw trip');a.setItem(draftKey,'A raw draft');
 a.setItem(privateArchiveKey,encodePrivateArchive({schema:1,kind:'wanderwhiz-private-workspace',entries:[[tripKey,'legacy raw']]}));
 assert.ok(saveTripStays(a,'orphan',[stay],{ownerId:'A'}).ok);
 a.setItem('wander.workspace-background.v1','private sync baseline');
 const recovery=accountRecoveryArchive(a, [['wander.pip.review-draft.v1.memory','in-memory draft']]);
 assert.match(recovery,/A raw trip|A raw draft/);assert.match(recovery,/orphan/);assert.match(recovery,/legacy raw|in-memory draft/);
 assert.doesNotMatch(recovery,/guest private|B private|wander.workspace-background.v1/);assert.match(recovery,/private-recovery-meta.*sync baseline/);
 const withAlternate=accountRecoveryArchive(a,[[draftKey,'newer unsaved draft']]);assert.match(withAlternate,/A raw draft/);assert.match(withAlternate,/newer unsaved draft/);assert.match(withAlternate,/private-draft-version/);
 const guest=f.scope(null),conflict=reviewPrivateArchiveRestore(guest,recovery);assert.ok(conflict.conflicts.length);
 assert.throws(()=>restorePrivateArchive(guest,recovery,conflict.snapshot,true));assert.equal(guest.getItem(tripKey),'guest private');
 const c=f.scope('C'),review=reviewPrivateArchiveRestore(c,recovery);assert.equal(review.conflicts.length,0);assert.equal(review.unreadable,true);
 assert.throws(()=>restorePrivateArchive(c,recovery,review.snapshot,true));keepRecoveryFileAsArchive(c,recovery,true);assert.equal(c.getItem(privateArchiveKey),recovery);assert.equal(c.getItem(tripKey),null);
 const good=f.scope('D'),safe=encodePrivateArchive({schema:1,kind:'wanderwhiz-private-workspace',entries:[[tripKey,JSON.stringify([trip])]]});
 const clean=reviewPrivateArchiveRestore(good,safe);assert.equal(clean.unreadable,false);restorePrivateArchive(good,safe,clean.snapshot,true);assert.equal(JSON.parse(good.getItem(tripKey)!)[0].id,trip.id);
});
test('recovery file refuses unknown keys, duplicate targets, changed destination and oversized input',()=>{
 const f=fixture(),a=f.scope('A');const good=JSON.stringify({schema:1,kind:'wanderwhiz-private-workspace',entries:[[tripKey,'raw']]});
 assert.throws(()=>parsePrivateArchive(JSON.stringify({schema:1,kind:'wanderwhiz-private-workspace',entries:[['firebase:authUser','credential']]})));
 assert.throws(()=>parsePrivateArchive(' '.repeat(4_000_001)));
 const review=reviewPrivateArchiveRestore(a,good);a.setItem(tripKey,'concurrent');assert.throws(()=>restorePrivateArchive(a,good,review.snapshot,true));
 assert.equal(a.getItem(tripKey),'concurrent');
});

test('reviewed account deletion freezes ordinary local writes, including stale captured scopes, while allowing exact export reads',()=>{
 const f=fixture(),a=f.scope('A');a.setItem(tripKey,'A');
 const another=captureWorkspaceStorage(f.raw),release=beginAccountErasureFreeze(f.raw,a,'fixture-token');
 assert.equal(accountErasureFrozen(f.raw,'A'),true);assert.throws(()=>another.setItem(tripKey,'late edit'),/paused/);assert.throws(()=>a.removeItem(tripKey),/paused/);assert.equal(a.getItem(tripKey),'A');
 assert.match(accountRecoveryArchive(a),/A/);
 const b=f.scope('B');b.setItem(tripKey,'B');assert.equal(b.getItem(tripKey),'B');release();
 assert.equal(accountErasureFrozen(f.raw,'A'),false);
 const a2=f.scope('A');a2.setItem(tripKey,'after cancelled deletion');assert.equal(a2.getItem(tripKey),'after cancelled deletion');
 beginAccountErasureFreeze(f.raw,a2,'interrupted');recoverAccountErasureFreeze(f.raw,a2);a2.setItem(tripKey,'after explicit recovery');assert.equal(a2.getItem(tripKey),'after explicit recovery');
});
test('write that races an erasure marker after precheck is rejected and rolled back rather than reported saved',()=>{
 const f=fixture(),a=f.scope('A');a.setItem(tripKey,'before');
 const rawSet=f.raw.setItem.bind(f.raw);let entered=false,release:()=>void=()=>{};
 f.raw.setItem=(key,value)=>{rawSet(key,value);if(!entered&&key.endsWith(tripKey)){entered=true;release=beginAccountErasureFreeze(f.raw,a,'racing-marker');}};
 assert.throws(()=>a.setItem(tripKey,'late'),/paused/);assert.equal(a.getItem(tripKey),'before');release();
});

test('private recovery does not silently attach an existing orphan lodging to an incoming trip',()=>{
 const f=fixture(),a=f.scope('A');assert.ok(saveTripStays(a,trip.id,[stay],{ownerId:'A'}).ok);
 const source=encodePrivateArchive({schema:1,kind:'wanderwhiz-private-workspace',entries:[[tripKey,JSON.stringify([trip])]]});
 const review=reviewPrivateArchiveRestore(a,source);assert.equal(review.conflicts.length,1);
 assert.throws(()=>restorePrivateArchive(a,source,review.snapshot,true));assert.equal(a.getItem(tripKey),null);assert.ok(a.getItem(tripStaysStorageKey(trip.id,'A')!));
});

test('explicit clear device removes guest and account recovery archives, not unrelated preferences',()=>{
 const f=fixture(),g=f.scope(null);g.setItem(privateArchiveKey,'guest archived recovery');g.setItem('wanderwhiz.pip.v2','{"dock":"float","size":32}');
 const a=f.scope('A');a.setItem(privateArchiveKey,'account archived recovery');a.setItem('wander.workspace-background.v1','private sync baseline');a.setItem('wanderwhiz.pip.v2','{"dock":"float","size":35}');
 activateTemporaryWorkspace('pref-fixture');const temp=captureWorkspaceStorage(f.raw);temp.setItem(privateArchiveKey,'temp archived recovery');temp.setItem('wanderwhiz.pip.v2','{"dock":"float","size":40}');f.raw.setItem('unrelated','keep');
 const guest=f.scope(null);clearDeviceTravel(f.raw,f.raw);assert.equal(f.raw.length,4);assert.equal(f.raw.getItem('unrelated'),'keep');assert.equal(guest.getItem(privateArchiveKey),null);assert.equal(guest.getItem('wanderwhiz.pip.v2'),'{"dock":"float","size":32}');
 const owner=f.scope('A');assert.equal(owner.getItem(privateArchiveKey),null);assert.equal(owner.getItem('wander.workspace-background.v1'),null);assert.equal(owner.getItem('wanderwhiz.pip.v2'),'{"dock":"float","size":35}');
 activateTemporaryWorkspace('pref-fixture');const reopened=captureWorkspaceStorage(f.raw);assert.equal(reopened.getItem(privateArchiveKey),null);assert.equal(reopened.getItem('wanderwhiz.pip.v2'),'{"dock":"float","size":40}');
});

test('temporary anonymous mode never exposes legacy guest or UID records, persists separately, and exports only reviewed temporary data',()=>{
 const f=fixture(),guest=f.scope(null);guest.setItem(tripKey,'legacy guest');guest.setItem(ledger,'legacy guest payment');assert.ok(saveTripStays(guest,trip.id,[stay],{ownerId:null}).ok);
 const a=f.scope('A');a.setItem(tripKey,'private A');a.setItem(ledger,'account payment');assert.ok(saveTripStays(a,trip.id,[stay],{ownerId:'A'}).ok);
 activateTemporaryWorkspace('temp-fixture');const temp=captureWorkspaceStorage(f.raw);assert.equal(temp.temporary,true);
 assert.equal(temp.getItem(tripKey),null);assert.equal(temp.getItem(ledger),null);assert.equal(temp.getItem(tripStaysStorageKey(trip.id,null)!),null);
 assert.throws(()=>temp.getItem(tripStaysStorageKey(trip.id,'A')!));assert.throws(()=>a.getItem(tripKey));
 temp.setItem(tripKey,JSON.stringify([trip]));temp.setItem(ledger,JSON.stringify({currency:'JPY',expenses:[{id:'temp-payment',name:'Temporary meal',amount:300,currency:'JPY',day:'2030-01-01',category:'Food'}]}));assert.ok(saveTripStays(temp,trip.id,[stay],{ownerId:null}).ok);
 const recovery=accountRecoveryArchive(temp);assert.match(recovery,/Guest legacy trip/);assert.doesNotMatch(recovery,/private A|legacy guest|account payment/);assert.match(recovery,/Temporary meal/);
 const realGuest=f.scope(null);assert.equal(realGuest.getItem(tripKey),'legacy guest');assert.equal(realGuest.getItem(ledger),'legacy guest payment');assert.throws(()=>temp.setItem(tripKey,'late temporary'));
 const restoredA=f.scope('A');assert.equal(restoredA.getItem(tripKey),'private A');assert.equal(restoredA.getItem(ledger),'account payment');activateTemporaryWorkspace('temp-fixture');const reopened=captureWorkspaceStorage(f.raw);assert.equal(JSON.parse(reopened.getItem(tripKey)!)[0].id,trip.id);
 assert.ok(readTripStays(reopened,trip.id,null).ok);
 activateTemporaryWorkspace('fresh-anonymous');const fresh=captureWorkspaceStorage(f.raw);assert.equal(fresh.getItem(tripKey),null);assert.equal(fresh.getItem(ledger),null);assert.deepEqual(savedTemporaryWorkspaceIds(f.raw),['temp-fixture']);assert.throws(()=>reopened.getItem(tripKey));
});

test('an unsaved guest memory draft is not exposed in temporary mode even when both have a null account UID',()=>{
 const f=fixture(),g=f.scope(null);f.fail(key=>key.includes('wander.pip.review-draft.v1.'));
 keepPipDraft({...trip,days:[{id:'d1',day:1,items:[]}],source:'manual',transport:'',conversation:[]},'guided',undefined,'memory-guest',false,g);
 assert.equal(readPipDraft('memory-guest',g)?.persistent,false);
 activateTemporaryWorkspace('temp-fixture');const t=captureWorkspaceStorage(f.raw);assert.equal(readPipDraft('memory-guest',t),null);assert.deepEqual(accountMemoryDraftEntries(t),[]);
 keepPipDraft({...trip,name:'Temp memory',days:[{id:'d1',day:1,items:[]}],source:'manual',transport:'',conversation:[]},'guided',undefined,'memory-temp',false,t);
 assert.match(accountRecoveryArchive(t,accountMemoryDraftEntries(t)),/Temp memory/);
 assert.equal(readPipDraft('memory-temp',f.scope(null)),null);
});

test('departing account revokes only its background opt-in, not records, archived data, or the next account',()=>{
 const f=fixture(),pref='wander.workspace-background.v1';
 const guest=f.scope(null);guest.setItem(pref,'unowned historic metadata');guest.setItem(tripKey,'guest');
 const b=f.scope('B');b.setItem(pref,'B consent');b.setItem(tripKey,'private B');
 const a=f.scope('A');a.setItem(pref,'A consent');a.setItem(tripKey,'private A');a.setItem(privateArchiveKey,'A archive');
 revokeDepartingWorkspaceSync(f.raw,'A');assert.equal(a.getItem(pref),'A consent','ordinary token refresh does not revoke consent');
 // Simulate a cross-tab Firebase update occurring before the onIdTokenChanged callback.
 f.change('B');revokeDepartingWorkspaceSync(f.raw,'B');assert.throws(()=>a.getItem(tripKey));
 const next=f.scope('B');assert.equal(next.getItem(pref),'B consent');assert.equal(next.getItem(tripKey),'private B');
 const returned=f.scope('A');assert.equal(returned.getItem(pref),null);assert.equal(returned.getItem(tripKey),'private A');assert.equal(returned.getItem(privateArchiveKey),'A archive');
 returned.setItem(pref,'new A consent');revokeDepartingWorkspaceSync(f.raw,null);
 const g=f.scope(null);assert.equal(g.getItem(pref),'unowned historic metadata');assert.equal(g.getItem(tripKey),'guest');
 assert.equal(f.scope('A').getItem(pref),null);assert.equal(f.scope('A').getItem(tripKey),'private A');
});

test('starter draft validates workspace context and rejects stale destination identity and malformed review',()=>{
 const f=fixture(),a=f.scope('A');
 const context='manual',draft={context,departureCity:'Sydney, Australia',destination:'Paris, France',confirmedCity:{name:'Tokyo, Japan',country:'JP',zone:'Asia/Tokyo',lat:35.68,lng:139.75},days:'3',travelerCount:2,budgetChoice:'amount',chosenCode:'AUD',budgetInput:'640',chosenDays:Object.fromEntries(Array.from({length:52},(_,i)=>['place-'+i,'1'])),review:{plan:{},overlapKey:'old'}};
 a.setItem(starterTripDraftKey,JSON.stringify(draft));
 assert.equal(readStarterTripDraft(a,'different context'),null);
 const restored=readStarterTripDraft(a,context);assert.equal(restored?.destination,'Paris, France');assert.equal(restored?.confirmedCity,null);assert.equal(restored?.review,null);assert.equal(restored?.budgetInput,'640');assert.equal(Object.keys(restored?.chosenDays??{}).length,52);
 assert.equal(readStarterTripDraft(f.scope('B'),context),null);
 assert.equal(readStarterTripDraft(f.scope(null),context),null);
 assert.equal(readStarterTripDraft(f.scope('A'),context)?.budgetInput,'640');
});
