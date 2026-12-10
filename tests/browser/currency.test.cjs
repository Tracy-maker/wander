const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.TEST_APP_URL || 'http://127.0.0.1:8787';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw new Error('Tests must run against a local server.');
const rateUrl = 'https://open.er-api.com/v6/latest/USD';
const fixture = () => ({ result: 'success', base_code: 'USD', time_last_update_unix: Math.floor(Date.now() / 1000) - 60,
  rates: { USD: 1, RUB: 80, AUD: 1.6, JPY: 160, CNY: 7.2, KRW: 1600, INR: 80, EUR: .92 } });
const headers = { 'access-control-allow-origin': '*' };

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
    await page.getByRole('heading', { name: 'Currency converter' }).waitFor();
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
    assert.equal(await page.getByRole('button', { name: /CNY/ }).count(), 0);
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
    await page.getByRole('button', { name: /^From USD/ }).click();
    await page.getByRole('button', { name: /JPY.*Yen/i }).click();
    const from = page.getByRole('button', { name: /^From JPY/ });
    const to = page.getByRole('button', { name: /^To AUD/ });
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

test('Coin Cove opens the currency guide without changing the four island trail stops', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.route(rateUrl, route => route.fulfill({ json: fixture(), headers }));
    await page.goto(base + '/help');
    await page.getByRole('button', { name: 'Coin Cove: currency guide' }).click();
    await page.getByRole('heading', { name: 'Compare exchange rates' }).waitFor();
    assert.equal(await page.getByRole('navigation', { name: 'Guide topics' }).getByRole('button', { name: 'Currency', exact: true }).getAttribute('aria-pressed'), 'true');
    assert.equal(await page.getByRole('navigation', { name: 'Journey stops' }).getByRole('button').count(), 4);
    await page.getByRole('heading', { name: 'Start at the dock' }).waitFor();
    await page.getByRole('link', { name: 'Open Currency converter' }).click();
    await page.waitForURL('**/currency');
    await page.getByRole('heading', { name: 'Currency converter' }).waitFor();
  } finally { await browser.close(); }
});
