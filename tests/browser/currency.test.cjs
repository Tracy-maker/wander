const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.TEST_APP_URL || 'http://127.0.0.1:8787';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw new Error('Tests must run against a local server.');
const rateUrl = 'https://open.er-api.com/v6/latest/USD';
const fixture = () => ({ result: 'success', base_code: 'USD', time_last_update_unix: Math.floor(Date.now() / 1000) - 60,
  rates: { USD: 1, RUB: 80, AUD: 1.6, JPY: 160, CNY: 7.2, KRW: 1600, INR: 80, EUR: .92 } });
const headers = { 'access-control-allow-origin': '*' };

for (const width of [390, 1280]) test('keeps the estimate, total and unit rate on one visual axis at '+width, async t => {
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width, height: 850 } });
  await page.route(rateUrl, route => route.fulfill({ json: fixture(), headers }));
  await page.goto(base + '/currency');
  await page.getByRole('button', { name: 'USD to EUR' }).click();
  const cards=await page.locator('.ww-currency-workspace>.ww-panel').evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width};}));
  assert.equal(cards.length,2);
  if(width>=900){
    assert.ok(Math.abs(cards[0].y-cards[1].y)<2);
    assert.ok(cards[0].right+12<=cards[1].x);
  }else{
    assert.ok(Math.abs(cards[0].x-cards[1].x)<2);
    assert.ok(cards[0].bottom+12<=cards[1].y);
  }
  const total = page.getByTestId('currency-total');
  await total.waitFor();
  const offsets = await total.evaluate(el => {
    const card = el.closest('.ww-currency-quote').getBoundingClientRect();
    return Array.from(el.parentElement.children, line => {
      const range = document.createRange();
      range.selectNodeContents(line);
      const text = range.getBoundingClientRect();
      return Math.abs(text.left + text.width / 2 - card.left - card.width / 2);
    });
  });
  assert.equal(offsets.length, 3);
  assert.ok(offsets.every(value => value < 2), JSON.stringify(offsets));
});

test('mobile converter handles the RUB to AUD example, swaps, and keeps amounts out of the request URL', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const requests = [];
    await page.route(rateUrl, route => {
      requests.push(route.request().url());
      return route.fulfill({ json: fixture(), headers });
    });
    await page.goto(base + '/currency');
    await page.getByRole('heading', { name: 'Know what it’s worth.' }).waitFor();
    await page.getByText('Convert amounts and compare recent exchange rates before you travel.', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'RUB to AUD' }).click();
    await page.getByRole('textbox', { name: 'Amount' }).fill('1000');
    await page.waitForFunction(() => /AUD\s*20\.00/.test(document.querySelector('[data-testid="currency-total"]')?.textContent ?? ''));
    await page.getByText(/Rates updated:/).waitFor();
    await page.getByRole('button', { name: 'Swap currencies' }).click();
    const from = page.getByRole('button', { name: /^From AUD/ });
    const to = page.getByRole('button', { name: /^To RUB/ });
    const fromSearch = page.getByRole('searchbox', { name: 'Search from currencies' });
    const toSearch = page.getByRole('searchbox', { name: 'Search to currencies' });
    assert.equal(await page.getByRole('searchbox').count(), 0);
    await from.click();
    await fromSearch.fill('South Korea');
    assert.equal(await page.getByRole('button', { name: /CNY.*Yuan/i }).count(), 0);
    await page.getByRole('button', { name: /KRW.*Won/i }).click();
    await page.getByRole('button', { name: /^From KRW/ }).waitFor();
    await to.click();
    await toSearch.fill('India');
    await page.getByRole('button', { name: /INR.*Rupee/i }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await toSearch.fill('inr');
    await toSearch.press('Enter');
    const newTo = page.getByRole('button', { name: /^To INR/ });
    await newTo.click();
    await toSearch.fill('not a currency');
    await page.getByText('No matching currencies.').waitFor();
    await toSearch.press('Escape');
    assert.equal(await newTo.getAttribute('aria-expanded'), 'false');
    assert.equal(await newTo.evaluate(el => document.activeElement === el), true);
    await page.getByRole('button', { name: 'USD to EUR' }).click();
    await page.getByRole('button', { name: /^From USD/ }).waitFor();
    assert.ok(requests.length > 0 && requests.every(url => url === rateUrl));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  } finally { await browser.close(); }
});

test('converter says rates are unavailable and retries without displaying an invented rate', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    let healthy = false;
    await page.route(rateUrl, route => healthy ? route.fulfill({ json: fixture(), headers }) : route.fulfill({ status: 503, headers }));
    await page.goto(base + '/currency');
    await page.getByText('Exchange rates are temporarily unavailable.').waitFor();
    assert.equal(await page.getByTestId('currency-total').count(), 0);
    healthy = true;
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.getByRole('button', { name: 'USD to EUR' }).click();
    await page.getByTestId('currency-total').waitFor();
  } finally { await browser.close(); }
});

test('desktop currency selectors stay independent and let you browse without typing', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.route(rateUrl, route => route.fulfill({ json: fixture(), headers }));
    await page.goto(base + '/currency');
    await page.getByText(/Rates updated:/).waitFor();
    await page.getByRole('button', { name: /^From Choose currency/ }).click();
    await page.getByRole('button', { name: /JPY.*Yen/i }).click();
    const from = page.getByRole('button', { name: /^From JPY/ });
    const to = page.getByRole('button', { name: /^To USD/ });
    await from.click();
    await to.click();
    assert.equal(await from.getAttribute('aria-expanded'), 'false');
    const search = page.getByRole('searchbox', { name: 'Search to currencies' });
    await search.fill('won');
    await search.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: /^To KRW/ }).waitFor();
    await from.waitFor();
  } finally { await browser.close(); }
});

test('the Currency journey stop opens the converter from the fifth island', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    await page.route(rateUrl, route => route.fulfill({ json: fixture(), headers }));
    await page.goto(base + '/help');
    const trail = page.getByRole('region', { name: 'Interactive tool trail' });
    const stops = trail.getByRole('navigation', { name: 'Journey stops' });
    await stops.getByRole('button', { name: 'Currency', exact: true }).click();
    await trail.getByRole('heading', { name: 'Check exchange rates', exact: true }).waitFor();
    assert.ok(await page.getByRole('heading', { name: 'Check exchange rates.', exact: true }).isVisible());
    assert.equal(await stops.getByRole('button').count(), 5);
    await trail.getByRole('link', { name: 'Open Currency converter', exact: true }).click();
    await page.waitForURL('**/currency');
    await page.getByRole('heading', { name: 'Know what it’s worth.' }).waitFor();
  } finally { await browser.close(); }
});

test('converter never guesses either currency or calls the location server after denial', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const locationRequests = [];
    await page.addInitScript(() => {
      navigator.geolocation.getCurrentPosition = (_ok, fail) => fail({ code: 1 });
    });
    await page.route(rateUrl, route => route.fulfill({ json: fixture(), headers }));
    await page.route('**/api/trip-location*', route => {
      locationRequests.push(route.request().url());
      return route.fulfill({ json: { country: 'AU', currency: 'AUD', source: 'approximate network location' } });
    });
    await page.goto(base + '/currency');
    await page.getByRole('button', { name: 'From Choose currency' }).waitFor();
    await page.getByRole('button', { name: /^To USD/ }).waitFor();
    await page.getByText('Choose the currency you have.').waitFor();
    assert.deepEqual(locationRequests, []);
    assert.equal(await page.getByTestId('currency-total').count(), 0);
    assert.ok(await page.getByRole('button', { name: 'Swap currencies' }).isDisabled());
    await page.getByRole('button', { name: 'AUD to USD', exact: true }).click();
    await page.getByRole('button', { name: /^From AUD/ }).waitFor();
    await page.getByTestId('currency-total').waitFor();
    assert.deepEqual(locationRequests, []);
  } finally { await browser.close(); }
});

for (const [country, currency, lat, lng] of [
  ['JP', 'JPY', 35.681236, 139.767125],
  ['RU', 'RUB', 55.755826, 37.617299],
  ['AU', 'AUD', -33.867487, 151.20699]
]) {
  test('converter selects ' + currency + ' as the local source with USD as the default target', async () => {
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage({ geolocation: { latitude: lat, longitude: lng }, permissions: ['geolocation'] });
      const locationRequests = [];
      await page.route(rateUrl, route => route.fulfill({ json: fixture(), headers }));
      await page.route('**/api/trip-location*', route => {
        const params = new URL(route.request().url()).searchParams;
        locationRequests.push([params.get('lat'), params.get('lng')]);
        return route.fulfill({ json: { country, currency, source: 'device location' } });
      });
      await page.goto(base + '/currency');
      await page.getByRole('button', { name: new RegExp('^From ' + currency) }).waitFor();
      await page.getByRole('button', { name: /^To USD/ }).waitFor();
      await page.getByTestId('currency-total').waitFor();
      assert.deepEqual(locationRequests, [[lat.toFixed(3), lng.toFixed(3)]]);
      assert.match(await page.getByTestId('currency-total').textContent(), /USD/);
      await page.getByRole('button', { name: /^To USD/ }).click();
      await page.getByRole('searchbox', { name: 'Search to currencies' }).fill('CNY');
      await page.getByRole('button', { name: /CNY.*Yuan/i }).click();
      await page.waitForFunction(()=>/CNY/.test(document.querySelector('[data-testid=currency-total]')?.textContent||''));
    } finally { await browser.close(); }
  });
}

test('a manually chosen source wins if the location currency comes back late', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ geolocation: { latitude: 35.68, longitude: 139.76 }, permissions: ['geolocation'] });
    let releaseLocation;
    const requested = new Promise(resolve => { releaseLocation = resolve; });
    let resumeResponse;
    const blocked = new Promise(resolve => { resumeResponse = resolve; });
    await page.route(rateUrl, route => route.fulfill({ json: fixture(), headers }));
    await page.route('**/api/trip-location*', async route => {
      releaseLocation();
      await blocked;
      return route.fulfill({ json: { country: 'JP', currency: 'JPY', source: 'device location' } }).catch(()=>{});
    });
    await page.goto(base + '/currency');
    await requested;
    await page.getByRole('button', {name:'From Choose currency'}).click();
    await page.getByRole('searchbox', { name: 'Search from currencies' }).fill('EUR');
    const cancelled = page.waitForEvent('requestfailed',{predicate:req=>req.url().includes('/api/trip-location')});
    await page.getByRole('button', { name: /^EUR/ }).click();
    await cancelled;
    resumeResponse();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.getByRole('button', { name: /^From EUR/ }).count(), 1);
    assert.equal(await page.getByRole('button', { name: /^To USD/ }).count(), 1);
  } finally { await browser.close(); }
});

test('converter restores local currency after a timeout on reload, or allows a manual choice after permission denial',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const requests=[];
 let visits=0;
 await page.addInitScript(()=>{
  let attempt=0;
  Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(ok,fail){
   if(localStorage.getItem('deny-geolocation'))return fail({code:1});
   if(++attempt===1)return fail({code:3});
   ok({coords:{latitude:43.65,longitude:-79.38}});
  }}});
 });
 await page.route(rateUrl,route=>route.fulfill({json:{...fixture(),rates:{...fixture().rates,CAD:1.37}},headers}));
 await page.route('**/api/trip-location?*',route=>{requests.push(route.request().url());return route.fulfill({json:{country:'CA',currency:'CAD',source:'device location'}});});
 for(;visits<2;visits++){
  if(visits===0)await page.goto(base+'/currency');else await page.reload();
  await page.getByRole('button',{name:/^From CAD/}).waitFor();
  assert.equal(requests.length,visits+1);
 }
 await page.evaluate(()=>localStorage.setItem('deny-geolocation','1'));
 await page.reload();
 const recovery=page.getByRole('region',{name:'Location is blocked'});
 await recovery.getByRole('button',{name:'Retry location',exact:true}).waitFor();
 await page.getByRole('button',{name:'RUB to AUD',exact:true}).click();
 await page.getByTestId('currency-total').waitFor();
 assert.equal(requests.length,2);
});

for (const width of [390, 1280]) {
  test('currency explains a failed country lookup and retries on ' + width + 'px', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({viewport: {width, height: 844},
      geolocation: {latitude: -37.8136, longitude: 144.9631}, permissions: ['geolocation']});
    let lookups = 0;
    await page.route(rateUrl, route => route.fulfill({json: fixture(), headers}));
    await page.route('**/api/trip-location?*', route => route.fulfill({json: ++lookups === 1
      ? {country: null, currency: null, source: null, degraded: true}
      : {country: 'AU', currency: 'AUD', source: 'device location'}}));
    await page.goto(base + '/currency');
    const recovery = page.getByRole('region', {name: 'Couldn’t find your local currency'});
    await recovery.getByText(/Your device shared its location/).waitFor();
    assert.equal(await page.getByTestId('currency-total').count(), 0);
    assert.ok(await recovery.getByRole('button', {name: 'Choose a currency'}).isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await recovery.getByRole('button', {name: 'Retry location'}).click();
    await page.getByRole('button', {name: /^From AUD/}).waitFor();
    await page.getByRole('button', {name: /^To USD/}).waitFor();
    await page.getByText('Local', {exact: true}).waitFor();
    const from=page.getByRole('button',{name:/^From AUD/});
    assert.equal(await from.evaluate(el=>document.getElementById(el.getAttribute('aria-describedby'))?.textContent),'Local');
    await page.getByTestId('currency-total').waitFor();
    assert.equal(lookups, 2);
  });
}

test('narrow estimates keep long totals, stale rates and amount errors distinct', async t => {
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:800}});
  const data=fixture();
  data.time_last_update_unix-=72*3600;
  await page.route(rateUrl,r=>r.fulfill({json:data,headers}));
  await page.goto(base+'/currency');
  await page.getByRole('button',{name:'AUD to JPY',exact:true}).click();
  await page.getByText(/Older rate/).waitFor();
  const amount=page.getByRole('textbox',{name:'Amount'});
  const total=page.getByTestId('currency-total');
  await amount.fill('1000000000000');
  assert.match(await total.innerText(),/JPY\s*100,000,000,000,000/);
  assert.ok(await total.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth));
  for(const [value,message] of [['1000000000001',/maximum/],['-1',/positive/],['0.1234567',/decimal/]]){
    await amount.fill(value);
    assert.match(await page.locator('#ww-currency-amount-error').innerText(),message);
    assert.equal(await total.count(),0);
    assert.equal(await page.getByText('Enter an amount to see the estimate.').count(),0);
  }
  await amount.fill('0');
  assert.match(await total.innerText(),/JPY\s*0/);
  assert.equal(await page.locator('#ww-currency-amount-error').count(),0);
});

test('a browser that never replies to location times out and leaves manual selection available', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport: {width: 390, height: 844}});
  await page.clock.install();
  await page.addInitScript(() => Object.defineProperty(navigator, 'geolocation', {
    configurable: true, value: {getCurrentPosition: () => {}}
  }));
  await page.route(rateUrl, route => route.fulfill({json: fixture(), headers}));
  await page.goto(base + '/currency');
  const waiting = page.getByRole('region', {name: 'Finding your location'});
  await waiting.getByRole('button', {name: 'Choose a currency'}).waitFor();
  await page.clock.fastForward(14_100);
  const recovery = page.getByRole('region', {name: 'Couldn’t get your device location'});
  await recovery.getByText(/Check your device’s location settings/).waitFor();
  await recovery.getByRole('button', {name: 'Choose a currency'}).click();
  await page.getByRole('searchbox', {name: 'Search from currencies'}).fill('JPY');
  await page.getByRole('button', {name: /JPY.*Yen/i}).click();
  await page.getByRole('button', {name: /^From JPY/}).waitFor();
  await page.getByTestId('currency-total').waitFor();
});

// At 860px the old wrapping row left USD → EUR by itself on a second line.
for (const width of [320,390,768,860,1280]) test('compact Quick picks select and highlight pairs at '+width, async () => {
  const browser=await chromium.launch({headless:true});
  try {
    const page=await browser.newPage({viewport:{width,height:870},hasTouch:width<650});
    const data=fixture();data.rates.CAD=1.4;
    await page.route(rateUrl, route=>route.fulfill({json:data,headers}));
    await page.goto(base+'/currency');
    const picks=page.getByRole('group',{name:'Quick picks'});
    const buttons=picks.getByRole('button');
    await buttons.last().waitFor();
    assert.equal(await buttons.count(),8);
    const amounts=page.getByRole('textbox',{name:'Amount'});
    await amounts.fill('250');
    const euro=picks.getByRole('button',{name:'USD to EUR',exact:true});
    if(width<650)await euro.tap();else {await euro.focus();await page.keyboard.press('Enter');}
    assert.equal(await euro.getAttribute('aria-pressed'),'true');
    assert.equal(await picks.locator('[aria-pressed=true]').count(),1);
    await page.waitForFunction(()=>/EUR\s*230[.,]00/.test(document.querySelector('[data-testid="currency-total"]')?.textContent??''));
    const jpy=picks.getByRole('button',{name:'AUD to JPY',exact:true});
    await jpy.click();
    assert.equal(await jpy.getAttribute('aria-pressed'),'true');
    assert.equal(await euro.getAttribute('aria-pressed'),'false');
    await page.waitForFunction(()=>/JPY\s*25[, ]?000/.test(document.querySelector('[data-testid="currency-total"]')?.textContent??''));
    assert.equal(await amounts.inputValue(),'250');
    await page.getByRole('button',{name:'Swap currencies'}).click();
    assert.equal(await picks.locator('[aria-pressed=true]').count(),0);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    const layout=await buttons.evaluateAll(els=>els.map(el=>{
      const {x,y,width,height}=el.getBoundingClientRect();
      return {x,y,width,height,size:parseFloat(getComputedStyle(el).fontSize),fits:el.scrollWidth<=el.clientWidth+1};
    }));
    const columns=width<=560?2:4;
    assert.ok(layout.every(item=>item.size<=13&&item.height>=44&&item.fits));
    assert.equal(new Set(layout.map(item=>item.y)).size,8/columns);
    for(const [i,item] of layout.entries()){
      assert.ok(Math.abs(item.width-layout[0].width)<1);
      assert.ok(Math.abs(item.x-layout[i%columns].x)<1);
      assert.equal(item.y,layout[i-i%columns].y);
    }
    if(process.env.CURRENCY_PICK_SCREENSHOTS){
      await picks.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
      await picks.screenshot({path:process.env.CURRENCY_PICK_SCREENSHOTS+'/'+width+'.png'});
    }
  } finally {await browser.close();}
});
