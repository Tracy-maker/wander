import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';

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
