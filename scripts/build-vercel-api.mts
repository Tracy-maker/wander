import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const routes = Object.fromEntries(['city-guide','discover','events','health','travel-agent','trip-location'].map(route=>[route,`server/api-handlers/${route}.mts`]));
routes['pip-failover-acceptance']='server/api-handlers/pip-failover-acceptance.mts';
routes['pip-cloudflare-preview']='server/api-handlers/pip-cloudflare-preview.mjs';

// Vercel packages only these ESM outputs. Bundling the TypeScript import graph
// ourselves prevents the platform's TS emitter from overwriting same-basename
// .mjs compatibility shims or losing named exports in shared utilities.
const {metafile} = await build({
  absWorkingDir: root,
  entryPoints: routes,
  outdir: 'server/runtime',
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  metafile: true,
});

for (const [output, details] of Object.entries(metafile.outputs)) {
  if (details.imports.some(item => !item.external || !item.path.startsWith('node:'))) {
    throw new Error(`Vercel API bundle ${output} has an unexpected runtime dependency.`);
  }
  if (!details.exports.includes('default')) {
    throw new Error(`Vercel API bundle ${output} does not export its handler.`);
  }
}
