import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convertAmount, normalizeRates, readAmount } from '../src/utils/exchangeRates.mjs';

const now = Date.UTC(2026, 11, 10, 10);
const fixture = { result: 'success', base_code: 'USD', time_last_update_unix: (now-1_000)/1000,
  rates: { USD: 1, RUB: 80, AUD: 1.6, CNY: 7.2, JPY: 160, KRW: 1600, INR: 80, MISSING: 2, EUR: -1 } };

test('reference rates support AUD, RUB, CNY, JPY, KRW and INR', () => {
  const rates = normalizeRates(fixture, now).rates;
  assert.deepEqual(Object.keys(rates), ['USD', 'RUB', 'AUD', 'CNY', 'JPY', 'KRW', 'INR']);
  assert.deepEqual(convertAmount(rates, '1000', 'RUB', 'AUD'), { amount: 1000, rate: 0.02, total: 20 });
  assert.equal(convertAmount(rates, '20', 'AUD', 'RUB').total, 1000);
  assert.equal(convertAmount(rates, '100', 'JPY', 'AUD').total, 1);
  assert.equal(convertAmount(rates, '10000', 'KRW', 'AUD').total, 10);
  assert.equal(convertAmount(rates, '1000', 'INR', 'AUD').total, 20);
  assert.equal(convertAmount(rates, '10', 'CNY', 'CNY').total, 10);
});

test('bad inputs and unavailable rates are not replaced with fabricated values', () => {
  for (const amount of ['', '-1', 'NaN', '1e4', '1,000', '1000000000001']) assert.equal(readAmount(amount), null);
  assert.equal(readAmount('.25'), 0.25);
  assert.equal(readAmount('0'), 0);
  assert.equal(convertAmount(fixture.rates, '100', 'RUB', 'XYZ'), null);
  assert.throws(() => normalizeRates({ ...fixture, time_last_update_unix: 0 }, now));
  assert.throws(() => normalizeRates({ ...fixture, result: 'error' }, now));
});
