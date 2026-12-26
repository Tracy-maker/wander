import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('ordinary Vercel builds do not invoke the historical live Geoapify pilot or Redis probe',()=>{
 const cfg=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
 const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
 // The only additional build step is configuration-only. It must never
 // dispatch a live provider, run the historical pilot, or query Redis.
 assert.equal(cfg.buildCommand,'node scripts/check-release-config.mts --vercel-build && npm run build:api && npm run build');
 assert.doesNotMatch(cfg.buildCommand,/run-geoapify|verify-geoapify|pilot|quota-preview/i);
 for(const name of ['build','build:api','vercel-build','prebuild','prebuild:api','postbuild','postbuild:api','prevercel-build','postvercel-build']){
  assert.doesNotMatch(pkg.scripts[name]??'',/geoapify|pilot|quota-preview/i);
 }
});

test('explicit historical Redis probe cannot seed or reset the live account namespace',()=>{
 const source=readFileSync(new URL('../scripts/verify-geoapify-quota-preview.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(source, /wanderwhiz-quota.*state:v1/);
 assert.match(source,/disposable-fixture-only/);
});
