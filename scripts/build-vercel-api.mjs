import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const routes = ['city-guide', 'discover', 'events', 'health', 'travel-agent', 'trip-location'];

// Vercel packages only these ESM outputs. Bundling the TypeScript import graph
// ourselves prevents the platform's TS emitter from overwriting same-basename
// .mjs compatibility shims or losing named exports in shared utilities.
const result = await build({
  absWorkingDir: root,
  entryPoints: Object.fromEntries(routes.map(route => [route, `server/api-handlers/${route}.mts`])),
  outdir: 'server/runtime',
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  metafile: true,
});

for (const [output, details] of Object.entries(result.metafile.outputs)) {
  if (details.imports.some(item => !item.external || !item.path.startsWith('node:'))) {
    throw new Error(`Vercel API bundle ${output} has an unexpected runtime dependency.`);
  }
  if (!details.exports.includes('default')) {
    throw new Error(`Vercel API bundle ${output} does not export its handler.`);
  }
}
