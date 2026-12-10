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
    assert.equal(await page.getByRole('combobox', { name: 'From' }).inputValue(), 'AUD');
    assert.equal(await page.getByRole('combobox', { name: 'To' }).inputValue(), 'RUB');
    const filter = page.getByRole('searchbox', { name: 'Filter by country or currency' });
    const from = page.getByRole('combobox', { name: 'From' });
    await filter.fill('South Korea');
    assert.equal(await from.locator('option[value=KRW]').count(), 1);
    assert.equal(await from.locator('option[value=CNY]').count(), 0);
    assert.equal(await from.inputValue(), 'AUD');
    await from.selectOption('KRW');
    await filter.fill('India');
    assert.equal(await from.locator('option[value=INR]').count(), 1);
    await filter.fill('inr');
    assert.equal(await from.locator('option[value=INR]').count(), 1);
    assert.equal(await from.inputValue(), 'KRW');
    await filter.fill('not a currency');
    await page.getByText('No matching currencies. Your current selections are still shown.').waitFor();
    await page.getByRole('button', { name: 'USD to EUR' }).click();
    assert.equal(await from.inputValue(), 'USD');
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
