import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifyClientBuild } from '../scripts/verify-client-build.mts';
import { clientEnvDefines, resolveBrowserEnv } from '../scripts/client-scripts.mts';

test('browser build defines only exact reviewed public settings, without mutating server settings', () => {
  const env = Object.freeze({
    MAP_RAPIDAPI_KEY: 'server-only-marker',
    VITE_FUTURE_API_SECRET: 'vite-forbidden-marker',
    REACT_APP_MAP_RAPIDAPI_KEY: 'forbidden-browser-marker',
    REACT_APP_GOOGLE_MAPS_API_KEY: 'retired-browser-marker',
    react_app_future_api_secret: 'forbidden-browser-marker',
    REACT_APP_AGENT_URL_PRIVATE: 'public-prefix-is-not-an-exact-match',
    REACT_APP_FIREBASE_PROJECT_ID: 'public-demo-project',
    REACT_APP_AGENT_URL: '/api/travel-agent',
  });
  const definitions = clientEnvDefines(env);
  assert.equal(definitions['process.env.REACT_APP_FIREBASE_PROJECT_ID'], '"public-demo-project"');
  assert.equal(definitions['process.env.REACT_APP_AGENT_URL'], '"/api/travel-agent"');
  assert.equal(definitions['process.env.REACT_APP_WEATHER_URL'], 'undefined');
  assert.doesNotMatch(JSON.stringify(definitions), /MARKER|secret|forbidden|PRIVATE|API_KEY.*server-only/i);
  assert.equal(Object.hasOwn(definitions, 'process.env'), false);
  assert.equal(Object.hasOwn(definitions, 'process.env.REACT_APP_GOOGLE_MAPS_API_KEY'), false);
  assert.equal(env.MAP_RAPIDAPI_KEY, 'server-only-marker');
});

const defaultFirebase = Object.freeze({
  REACT_APP_FIREBASE_PROJECT_ID: 'main-fixture',
  REACT_APP_FIREBASE_AUTH_DOMAIN: 'main-fixture.example.invalid',
  REACT_APP_FIREBASE_API_KEY: 'main-fixture-public-key',
  REACT_APP_FIREBASE_APP_ID: 'main-fixture-app',
  REACT_APP_FIREBASE_STORAGE_BUCKET: 'main-fixture-bucket',
  REACT_APP_TRIP_SYNC_ENABLED: 'true',
  REACT_APP_TRIP_WORKSPACE_ENABLED: 'true',
  REACT_APP_TRIP_STAY_SYNC_ENABLED: 'true',
});
const previewFirebase = Object.freeze({
  REACT_APP_PREVIEW_FIREBASE_PROJECT_ID: 'sandbox-fixture',
  REACT_APP_PREVIEW_FIREBASE_AUTH_DOMAIN: 'sandbox-fixture.example.invalid',
  REACT_APP_PREVIEW_FIREBASE_API_KEY: 'sandbox-fixture-public-key',
  REACT_APP_PREVIEW_FIREBASE_APP_ID: 'sandbox-fixture-app',
});

test('hosted preview never receives inherited Firebase settings or flags when isolation is missing', () => {
  const preview = { VERCEL_ENV: 'preview' };
  for (const env of [
    defaultFirebase,
    { ...defaultFirebase, ...previewFirebase, REACT_APP_PREVIEW_FIREBASE_API_KEY: '' },
    { ...defaultFirebase, ...previewFirebase, REACT_APP_PREVIEW_FIREBASE_PROJECT_ID: ' MAIN-fixture ' },
    { ...defaultFirebase, ...previewFirebase, REACT_APP_PREVIEW_FIREBASE_AUTH_DOMAIN: 'MAIN-fixture.example.invalid.' },
    previewFirebase,
  ]) {
    const definitions = clientEnvDefines(resolveBrowserEnv(env, preview));
    assert.equal(definitions['process.env.REACT_APP_FIREBASE_PROJECT_ID'], 'undefined');
    assert.equal(definitions['process.env.REACT_APP_TRIP_SYNC_ENABLED'], 'undefined');
    assert.equal(definitions['process.env.REACT_APP_TRIP_WORKSPACE_ENABLED'], 'undefined');
    assert.equal(definitions['process.env.REACT_APP_TRIP_STAY_SYNC_ENABLED'], 'undefined');
    assert.doesNotMatch(JSON.stringify(definitions), /main-fixture|sandbox-fixture/);
  }
});

test('verified isolation can use only preview-specific configuration; production and local are unchanged', () => {
  const env = Object.freeze({ ...defaultFirebase, ...previewFirebase, REACT_APP_AGENT_URL: '/api/travel-agent' });
  const preview = { VERCEL_ENV: 'preview', VERCEL_TARGET_ENV: 'staging' };
  const definitions = clientEnvDefines(resolveBrowserEnv(env, preview));
  assert.equal(definitions['process.env.REACT_APP_FIREBASE_PROJECT_ID'], '"sandbox-fixture"');
  assert.equal(definitions['process.env.REACT_APP_FIREBASE_STORAGE_BUCKET'], 'undefined');
  assert.equal(definitions['process.env.REACT_APP_TRIP_SYNC_ENABLED'], '"true"');
  assert.equal(definitions['process.env.REACT_APP_TRIP_WORKSPACE_ENABLED'], '"true"');
  assert.equal(definitions['process.env.REACT_APP_TRIP_STAY_SYNC_ENABLED'], '"true"');
  assert.equal(resolveBrowserEnv({ ...env, REACT_APP_TRIP_WORKSPACE_ENABLED: 'false' }, preview).REACT_APP_TRIP_STAY_SYNC_ENABLED, undefined);
  assert.equal(definitions['process.env.REACT_APP_AGENT_URL'], '"/api/travel-agent"');
  assert.doesNotMatch(JSON.stringify(definitions), /main-fixture|PREVIEW_FIREBASE/);
  assert.equal(resolveBrowserEnv({ ...env, REACT_APP_TRIP_SYNC_ENABLED: 'false' }, preview).REACT_APP_TRIP_WORKSPACE_ENABLED, undefined);
  assert.equal(resolveBrowserEnv(defaultFirebase, { VERCEL: '1' }).REACT_APP_FIREBASE_PROJECT_ID, undefined);
  assert.equal(resolveBrowserEnv(defaultFirebase, { VERCEL_ENV: 'production' }), defaultFirebase);
  assert.equal(resolveBrowserEnv(defaultFirebase, {}), defaultFirebase);
});

test('client artifact guard inspects generated scripts and their source maps', async t => {
  const build = await mkdtemp(join(tmpdir(), 'wanderwhiz-browser-guard-'));
  t.after(() => rm(build, { recursive: true, force: true }));
  const scripts = join(build, 'static', 'js');
  await mkdir(scripts, { recursive: true });
  await assert.rejects(verifyClientBuild(build), /No browser JavaScript/);
  await writeFile(join(scripts, 'main.js'), 'console.log("public browser configuration")');
  await verifyClientBuild(build);
  await writeFile(join(scripts, 'main.js.map'), '{"sourcesContent":["wanderwhiz_ci_provider_credential_canary"]}');
  await assert.rejects(verifyClientBuild(build), /main\.js\.map/);
});
