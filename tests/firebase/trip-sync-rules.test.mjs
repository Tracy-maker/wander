import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';

// Use only disposable fixture identities and a local Firebase demo project.
// Never load live credentials or point this suite at a real database.
const projectId = 'demo-wanderwhiz-privacy';
const loopback = /^127\.0\.0\.1:(\d{1,5})$/.exec(process.env.FIRESTORE_EMULATOR_HOST ?? '');
if (!loopback) throw new Error('Start the local Firebase emulator with the privacy test config.');

let emulator;
before(async () => {
  const rules = await readFile(new URL('../../trip-sync.firestore.rules', import.meta.url), 'utf8');
  emulator = await initializeTestEnvironment({
    projectId, firestore: { host: '127.0.0.1', port: Number(loopback[1]), rules },
  });
  await emulator.clearFirestore();
});
after(async () => { await emulator?.cleanup(); });

const passwordUser = (id, emailVerified = true) => emulator.authenticatedContext(id, {
  email_verified: emailVerified, firebase: { sign_in_provider: 'password' },
}).firestore();
const tripRef = (db, uid) => doc(db, 'wanderTripSync', uid);
const document = (revision, ids = ['test-plan']) => ({
  schema: 1, revision, trips: ids.map(id => ({ id, destination: 'Tokyo' })),
});

test('verified email owner can create, read, update and remove the intended backup', async () => {
  const uid = 'fixture-owner';
  const ref = tripRef(passwordUser(uid), uid);
  await assertSucceeds(setDoc(ref, document(1)));
  assert.deepEqual((await assertSucceeds(getDoc(ref))).data(), document(1));
  await assertSucceeds(setDoc(ref, document(2, ['edited-plan'])));
  assert.deepEqual((await assertSucceeds(getDoc(ref))).data(), document(2, ['edited-plan']));
  await assertSucceeds(deleteDoc(ref));
  assert.equal((await assertSucceeds(getDoc(ref))).exists(), false);
});

test('backup is not available to a visitor, unverified user, or another verified account', async () => {
  const uid = 'fixture-private-owner';
  const owner = passwordUser(uid);
  await assertSucceeds(setDoc(tripRef(owner, uid), document(1)));
  for (const unrelated of [
    emulator.unauthenticatedContext().firestore(),
    passwordUser(uid, false),
    passwordUser('fixture-unrelated-account'),
  ]) {
    const ref = tripRef(unrelated, uid);
    await assertFails(getDoc(ref));
    await assertFails(setDoc(ref, document(2)));
    await assertFails(deleteDoc(ref));
  }
  await assertFails(getDocs(collection(owner, 'wanderTripSync')));
  assert.deepEqual((await assertSucceeds(getDoc(tripRef(owner, uid)))).data(), document(1));
});

test('verified owner can round trip departure and arrival in individual and workspace backups', async () => {
  const uid = 'fixture-arrival-owner';
  const owner = passwordUser(uid);
  const stranger = passwordUser('fixture-arrival-stranger');
  const sample = {
    id: 'arrival-plan', destination: 'Tokyo', startDate: '2026-12-12', departureCity: 'Osaka, Japan',
    arrival: { date: '2026-12-12', departureDate: '2026-12-11', time: '19:00', planThatDay: false },
  };
  const ref = tripRef(owner, uid);
  await assertSucceeds(setDoc(ref, {schema: 1, revision: 1, trips: [sample]}));
  assert.deepEqual((await assertSucceeds(getDoc(ref))).data().trips, [sample]);
  await assertFails(getDoc(tripRef(stranger, uid)));

  const path = ['wanderTravelWorkspace', uid];
  const root = doc(owner, ...path);
  const item = doc(owner, ...path, 'records', 'trip_arrival-plan');
  const batch = writeBatch(owner);
  batch.set(root, {schema: 1, revision: 1, recordCount: 1, updatedAt: serverTimestamp()});
  batch.set(item, {schema: 1, id: 'trip_arrival-plan', kind: 'trip', key: sample.id, value: sample, revision: 1});
  await assertSucceeds(batch.commit());
  assert.deepEqual((await assertSucceeds(getDoc(item))).data().value, sample);
  await assertFails(getDoc(doc(stranger, ...path, 'records', 'trip_arrival-plan')));
});

test('owner writes must have the supported shape, maximum synced trip count, and next revision', async () => {
  const uid = 'fixture-document-owner';
  const ref = tripRef(passwordUser(uid), uid);
  await assertFails(setDoc(ref, document(2)));
  await assertSucceeds(setDoc(ref, document(1)));
  await assertFails(setDoc(ref, document(1)));
  await assertFails(setDoc(ref, document(3)));
  await assertFails(setDoc(ref, { ...document(2), unsupportedField: true }));
  await assertFails(setDoc(ref, document(2, ['1', '2', '3', '4'])));
  assert.deepEqual((await assertSucceeds(getDoc(ref))).data(), document(1));
});


test('device backup is optional, bounded and restricted to the verified account', async () => {
  const uid = 'fixture-device-owner';
  const collectionName = 'wanderDeviceBackup';
  const owner = passwordUser(uid);
  const ref = doc(owner, collectionName, uid);
  const backup = (revision, payload = '{"schema":1,"entries":{}}') =>
    ({ schema: 1, revision, payload, updatedAt: serverTimestamp() });
  await assertFails(setDoc(ref, backup(2)));
  await assertSucceeds(setDoc(ref, backup(1)));
  assert.equal((await assertSucceeds(getDoc(ref))).data().payload, backup(1).payload);
  await assertFails(setDoc(ref, backup(1)));
  await assertFails(setDoc(ref, { ...backup(2), extra: 'no' }));
  await assertFails(setDoc(ref, backup(2, 'x'.repeat(700001))));
  await assertSucceeds(setDoc(ref, backup(2)));
  for (const outsider of [emulator.unauthenticatedContext().firestore(), passwordUser(uid,false), passwordUser('fixture-other-device')]) {
    const other = doc(outsider, collectionName, uid);
    await assertFails(getDoc(other));
    await assertFails(setDoc(other, backup(3)));
    await assertFails(deleteDoc(other));
  }
  await assertFails(getDocs(collection(owner, collectionName)));
  await assertSucceeds(deleteDoc(ref));
});

test('structured account workspace requires the owner and a versioned atomic update', async () => {
  const uid = 'fixture-workspace-owner';
  const signed = passwordUser(uid);
  const root = doc(signed, 'wanderTravelWorkspace', uid);
  const item = doc(collection(root, 'records'), 'budget_JPY');
  const record = {schema: 1, id: 'budget_JPY', kind: 'budget', key: 'JPY', value: {currency:'JPY',amount:5000},revision:1};
  await assertFails(setDoc(item, record));
  const init = writeBatch(signed);
  init.set(root,{schema:1,revision:1,recordCount:1,updatedAt:serverTimestamp()});
  init.set(item,record);
  await assertSucceeds(init.commit());
  await assertSucceeds(getDoc(item));
  await assertSucceeds(getDocs(query(collection(root,'records'),limit(351))));
  await assertFails(getDocs(collection(root,'records')));
  await assertFails(setDoc(item,{...record,value:{currency:'JPY',amount:6000}}));
  const nonOwner = passwordUser('fixture-workspace-stranger');
  const unverified = passwordUser(uid,false);
  for(const db of [nonOwner,unverified,emulator.unauthenticatedContext().firestore()]){
    const p=doc(db,'wanderTravelWorkspace',uid);
    await assertFails(getDoc(p));
    await assertFails(getDocs(query(collection(p,'records'),limit(351))));
    await assertFails(deleteDoc(p));
  }
  const remove = writeBatch(signed);
  remove.delete(item);
  remove.delete(root);
  await assertSucceeds(remove.commit());
  assert.equal((await assertSucceeds(getDoc(root))).exists(),false);
});
