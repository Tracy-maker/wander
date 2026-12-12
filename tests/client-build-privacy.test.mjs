import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifyClientBuild } from '../scripts/verify-client-build.mjs';
import clientScripts from '../scripts/client-scripts.cjs';

test('browser build keeps only reviewed public settings without changing server-only settings', () => {
  const env = {
    MAP_RAPIDAPI_KEY: 'server-only-marker',
    REACT_APP_MAP_RAPIDAPI_KEY: 'forbidden-browser-marker',
    react_app_future_api_secret: 'forbidden-browser-marker',
    REACT_APP_FIREBASE_PROJECT_ID: 'public-demo-project',
    REACT_APP_AGENT_URL: '/api/travel-agent',
  };
  clientScripts.scrubClientEnv(env);
  assert.deepEqual(env, {
    MAP_RAPIDAPI_KEY: 'server-only-marker',
    REACT_APP_FIREBASE_PROJECT_ID: 'public-demo-project',
    REACT_APP_AGENT_URL: '/api/travel-agent',
  });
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
