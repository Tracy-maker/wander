const {test} = require('node:test');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');

const base = process.env.TEST_APP_URL || 'http://127.0.0.1:8787';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw Error('Local test server required');

async function openPage(t, viewport) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport, reducedMotion: 'reduce'});
  page.setDefaultTimeout(10000);
  await page.addInitScript(() => Object.defineProperty(navigator, 'geolocation', {
    value: {getCurrentPosition: (_, fail) => fail({code: 1})}
  }));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.origin === new URL(base).origin ? route.continue() : route.abort();
  });
  return page;
}

const focused = locator => locator.evaluate(el => document.activeElement === el);

test('Skip link is the first desktop tab stop, goes to the single main landmark, and is not a URL change', async t => {
  const page = await openPage(t, {width: 1280, height: 900});
  await page.goto(base);
  const main = page.getByRole('main');
  const skip = page.getByRole('link', {name: 'Skip to main content'});
  assert.equal(await main.count(), 1);
  assert.ok((await skip.boundingBox()).y < 0);
  await page.keyboard.press('Tab');
  assert.ok(await focused(skip));
  assert.ok((await skip.boundingBox()).y >= 0);
  assert.equal(await skip.evaluate(el => getComputedStyle(el).outlineWidth), '3px');
  await page.keyboard.press('Enter');
  assert.ok(await focused(main));
  assert.equal(new URL(page.url()).hash, '');
  await page.keyboard.press('Tab');
  assert.ok(await main.evaluate(el => el.contains(document.activeElement)));
});

test('phone navigation discloses keyboard-accessible links, closes on Escape, and preserves focus after navigation', async t => {
  const page = await openPage(t, {width: 360, height: 800});
  await page.goto(base);
  const nav = page.getByRole('navigation', {name: 'Main navigation'});
  const menu = page.locator('.ww-menu');
  assert.equal(await nav.count(), 0, 'collapsed links are outside the accessibility tree');
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
  const target = await menu.getAttribute('aria-controls');
  assert.equal(await page.locator('#' + target).count(), 1);
  const hitArea = await menu.boundingBox();
  assert.ok(hitArea.width >= 44 && hitArea.height >= 44);
  for (let n = 0; n < 3; n++) await page.keyboard.press('Tab');
  assert.ok(await focused(menu));
  await page.keyboard.press('Enter');
  assert.equal(await menu.getAttribute('aria-expanded'), 'true');
  await page.keyboard.press('Tab');
  assert.ok(await focused(nav.getByRole('link', {name: 'Home', exact: true})));
  assert.equal(await nav.getByRole('link', {name: 'Home', exact: true}).getAttribute('aria-current'), 'page');

  await page.keyboard.press('Escape');
  assert.ok(await focused(menu));
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
  assert.equal(await nav.count(), 0);

  await page.keyboard.press('Enter');
  for (let n = 0; n < 5; n++) await page.keyboard.press('Tab');
  assert.ok(await focused(nav.getByRole('link', {name: 'My trip', exact: true})));
  await page.keyboard.press('Enter');
  await page.waitForURL('**/trip');
  const main = page.getByRole('main');
  await main.getByRole('heading', {name: 'My Trip', exact: true}).waitFor();
  assert.ok(await focused(main));
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
  assert.equal(await nav.count(), 0);
  await page.keyboard.press('Tab');
  assert.ok(await main.evaluate(el => el.contains(document.activeElement)));
});

test('short tablet viewport can keyboard scroll the open navigation without trapping focus', async t => {
  const page = await openPage(t, {width: 768, height: 400});
  await page.goto(base);
  const menu = page.getByRole('button', {name: 'Open navigation'});
  await menu.focus();
  await page.keyboard.press('Enter');
  const nav = page.getByRole('navigation', {name: 'Main navigation'});
  for (let n = 0; n < 5; n++) await page.keyboard.press('Tab');
  const last = nav.getByRole('link', {name: 'My trip', exact: true});
  assert.ok(await focused(last));
  const box = await last.boundingBox();
  assert.ok(box.y >= 74 && box.y + box.height <= 401, 'last link remains reachable in a short viewport');
  await page.keyboard.press('Tab');
  assert.equal(await nav.count(), 0);
  assert.ok(await page.getByRole('main').evaluate(el => el.contains(document.activeElement)));
});

for (const [name, width, height] of [['phone', 360, 800], ['tablet', 768, 1024], ['desktop', 1280, 900]]) {
  test(`My Trip's four independent routes have visible section labels and no page overflow on ${name} (${width} × ${height})`, async t => {
    const page = await openPage(t, {width, height});
    for (const [hash, label, heading] of [
      ['', 'My Journeys', 'My Trip'],
      ['#trip-favorites', 'My Favorites', 'Places you’ve saved'],
      ['#trip-spending', 'Daily Spending', 'Budget & spending'],
      ['#trip-sync', 'My Account / Sync', 'My Account / Sync'],
    ]) {
      await page.goto(base + '/trip' + hash);
      const main = page.getByRole('main');
      const sections = main.getByRole('navigation', {name: 'My Trip sections'});
      await main.getByRole('heading', {name: heading, exact: true}).waitFor();
      for (const section of ['My Journeys', 'My Favorites', 'Daily Spending', 'My Account / Sync']) {
        const link = sections.getByRole('link', {name: section, exact: true});
        await link.waitFor();
        assert.equal(await link.textContent().then(text => text.trim()), section);
        const rect = await link.boundingBox();
        assert.ok(rect.x >= 0 && rect.x + rect.width <= width + 1, section);
        assert.equal(await link.getAttribute('aria-current'), section === label ? 'page' : null);
      }
      assert.ok(await main.evaluate(() => document.documentElement.scrollWidth <= innerWidth), hash);
    }
  });
}

test('shared supporting text and navigation focus colours remain readable on their default surfaces', async t => {
  const page = await openPage(t, {width: 1280, height: 900});
  await page.goto(base);
  const colors = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    return Object.fromEntries(['muted', 'white', 'cream', 'focus-ink', 'focus-light', 'dark'].map(key => [
      key, style.getPropertyValue('--ww-' + key).trim(),
    ]));
  });
  const luminance = hex => {
    assert.match(hex, /^#(?:[\da-f]{3}|[\da-f]{6})$/i);
    const normalized = hex.length === 4 ? hex.slice(1).replace(/./g, value => value.repeat(2)) : hex.slice(1);
    const channels = normalized.match(/../g).map(value => parseInt(value, 16) / 255);
    const linear = channels.map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  };
  for (const [foreground, background] of [['muted', 'cream'], ['muted', 'white'], ['focus-ink', 'white'], ['focus-light', 'dark']]) {
    const values = [luminance(colors[foreground]), luminance(colors[background])].sort((a, b) => b - a);
    const ratio = (values[0] + 0.05) / (values[1] + 0.05);
    assert.ok(ratio >= 4.5, `${foreground} on ${background}: ${ratio.toFixed(2)}`);
  }
});

for(const [label,segment,destination] of [['Currency','Currency','travel-essentials/currency'],['Agenda','Events','events']]){
  test('keyboard focus and Skip follow '+label+' after its first lazy load',async t=>{
    const page=await openPage(t,{width:1280,height:900});
    await page.route(new RegExp('/static/js/'+segment+'[.][a-z0-9]+[.]chunk[.]js$'),async route=>{
      await new Promise(resolve=>setTimeout(resolve,150));
      await route.continue();
    });
    await page.goto(base);
    const primary=page.getByRole('navigation',{name:'Main navigation'});
    await primary.getByRole('link',{name:label==='Currency'?'Travel Essentials':label,exact:true}).focus();
    await page.keyboard.press('Enter');
    if(label==='Currency'){
      await page.waitForURL('**/travel-essentials');
      const tab=page.getByRole('navigation',{name:'Travel Essentials tools'}).getByRole('link',{name:'Currency',exact:true});
      await tab.focus();await page.keyboard.press('Enter');
    }
    await page.waitForURL('**/'+destination);
    const main=page.locator('main:not([data-ww-route-loading])');
    await main.getByRole('heading',{level:1}).waitFor();
    await page.waitForFunction(()=>{const m=document.querySelector('main:not([data-ww-route-loading])');return m&&(document.activeElement===m||document.activeElement===m.querySelector('h1'));});
    const skip=page.getByRole('link',{name:'Skip to main content'});
    await skip.focus();
    await page.keyboard.press('Enter');
    assert.ok(await focused(main));
    assert.equal(await page.getByRole('main').count(),1);
  });
}

for(const width of [390,1280]){
  test('User Guide loads only when opened and restores keyboard focus at '+width+'px',async t=>{
    const page=await openPage(t,{width,height:900});
    let requested=0,release;
    const pending=new Promise(resolve=>{release=resolve;});
    t.after(release);
    await page.route(/\/static\/js\/Help[.][a-z0-9]+[.]chunk[.]js$/,async route=>{
      requested++;
      await pending;
      await route.continue();
    });
    await page.goto(base);
    assert.equal(requested,0,'the homepage does not load the User Guide script');
    const link=page.locator('.ww-home-actions').getByRole('link',{name:'User Guide',exact:true});
    await link.focus();
    await page.keyboard.press('Enter');
    try{
      await page.getByRole('status').filter({hasText:'Opening User Guide…'}).waitFor();
      assert.equal(await page.getByRole('main').count(),1);
    }finally{release();}
    const heading=page.getByRole('main').getByRole('heading',{level:1});
    await heading.waitFor();
    assert.equal(requested,1);
    await page.waitForFunction(()=>document.activeElement===document.querySelector('main h1'));
    await page.getByRole('button',{name:'Start the trail'}).waitFor();
  });
}
