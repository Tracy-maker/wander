import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

test('all six Vercel entries run in an isolated JS-only function bundle', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'wander-vercel-runtime-'));
  try {
    await mkdir(join(fixture, 'api'));
    await mkdir(join(fixture, 'server/runtime'), { recursive: true });
    for (const route of ['city-guide', 'discover', 'events', 'health', 'travel-agent', 'trip-location']) {
      for (const folder of ['api', 'server/runtime']) {
        const file = `${folder}/${route}.mjs`;
        await copyFile(new URL(`../${file}`, import.meta.url), join(fixture, file));
      }
    }
    // The real Preview failed on import, before any request handler ran.
    // Do not let native TypeScript stripping or the checkout hide missing code.
    execFileSync(process.execPath, ['--no-experimental-strip-types', '--input-type=module', '--eval', `
      import assert from 'node:assert/strict';
      const routes = [
        ['city-guide', 'GET', 400],
        ['discover', 'GET', 400],
        ['events', 'GET', 400],
        ['health', 'GET', 200],
        ['travel-agent', 'GET', 405],
        ['trip-location', 'POST', 405],
      ];
      for (const [name, method, code] of routes) {
        const { default: handler } = await import('./api/' + name + '.mjs');
        let status = 0;
        let payload;
        await handler({ method, query: {}, headers: {} }, {
          setHeader() {},
          status(value) { status = value; return this; },
          json(value) { payload = value; return this; },
        });
        assert.equal(status, code, name);
        if (name === 'health') {
          assert.equal(payload.apiVersion, '1');
          assert.equal(payload.ok, true);
        } else assert.equal(typeof payload.message, 'string', name);
      }
    `], { cwd: fixture, stdio: 'pipe' });
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});
