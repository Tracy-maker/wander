import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifyClientBuild } from '../scripts/verify-client-build.mts';
import { clientEnvDefines } from '../scripts/client-scripts.mts';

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
