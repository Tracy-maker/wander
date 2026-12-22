const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {fixturePath}=require('./fixtures/artwork-fixture.cjs');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
const cloud='https://wanderwhiz-assets.web.app/v1';
const previewOrigin='http://wanderwhiz-artwork.test';
test('production-style public artwork URL, immutable approved trip and isolated local fallback',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1280,height:900},reducedMotion:'reduce'});
 const requests=[];
 await page.route('**/*',route=>route.abort());
 await page.route(previewOrigin+'/**',async route=>{
  const u=new URL(route.request().url());const response=await route.fetch({url:base+u.pathname+u.search});
  await route.fulfill({response});
 });
 await page.route('https://wanderwhiz-assets.web.app/v1/**',route=>{
  const url=new URL(route.request().url());requests.push(url.pathname);
  const local=url.pathname.replace(/^\/v1\//,'').replace('guide/user-guide/trip-8cf375fa.webp','guide/user-guide/trip.webp');
  if (local==='guide/home-photo/plan.webp') return route.abort();
  const file=fixturePath(local)||path.join(process.cwd(),local.startsWith('assets/')?'src':'public',local);
  return route.fulfill({path:file});
 });
 // Do not let other providers make real requests during this visual regression.
 await page.goto(previewOrigin+'/');
 const hero=page.locator('[data-artwork-path="/assets/Home.webp"]');
 await hero.evaluate(img=>img.decode());assert.equal(await hero.getAttribute('src'),cloud+'/assets/Home.webp');
 const plan=page.locator('[data-artwork-path="/guide/home-photo/plan.webp"]');
 await plan.scrollIntoViewIfNeeded();
 await page.waitForFunction(()=>{const i=document.querySelector('[data-artwork-path="/guide/home-photo/plan.webp"]');return i?.getAttribute('data-artwork-unavailable')==='true'&&i.naturalWidth>0;});
 assert.ok(requests.includes('/v1/guide/home-photo/plan.webp'));
 await page.goto(previewOrigin+'/help');const guide=page.locator('[data-artwork-path="/guide/user-guide/trip.webp"]').first();
 await guide.evaluate(img=>img.decode());assert.equal(await guide.getAttribute('src'),cloud+'/guide/user-guide/trip-8cf375fa.webp');
 assert.ok(!requests.includes('/v1/guide/user-guide/trip.webp'));
});
