import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
const config=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url)));
const headers=Object.fromEntries(config.headers.find(r=>r.source==='/(.*)').headers.map(h=>[h.key.toLowerCase(),h.value]));
test('all deployment paths have clickjacking, MIME, permission and transport protections',()=>{
 assert.equal(headers['x-frame-options'],'DENY');assert.equal(headers['x-content-type-options'],'nosniff');
 assert.match(headers['strict-transport-security'],/max-age=63072000/);
 assert.match(headers['referrer-policy'],/^strict-origin-when-cross-origin$/);
 assert.match(headers['permissions-policy'],/geolocation=\(self\)/);
 for(const name of ['camera','microphone','payment','usb'])assert.match(headers['permissions-policy'],new RegExp(name+'=\\(\\)'));
 const enforced=headers['content-security-policy'];assert.match(enforced,/frame-ancestors 'none'/);assert.match(enforced,/object-src 'none'/);assert.match(enforced,/base-uri 'self'/);
});
test('CSP resource restrictions are staged report-only, with no broad host or script exceptions',()=>{
 const staged=headers['content-security-policy-report-only'];assert.match(staged,/default-src 'none'/);assert.doesNotMatch(staged,/unsafe-eval|\sand\s|\s\*/);
 const scripts=staged.split('; ').find(d=>d.startsWith('script-src '));assert.doesNotMatch(scripts,/unsafe-inline|data:|blob:|https:\s|\*/);
 assert.match(staged,/style-src-attr 'unsafe-inline'/,'existing scoped dynamic layout styles must be preserved during staged validation');
 assert.doesNotMatch(headers['content-security-policy'],/script-src|default-src|style-src/,'do not enforce resource directives until actual browser and provider evidence');
});
