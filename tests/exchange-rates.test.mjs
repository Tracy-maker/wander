import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convertAmount, loadExchangeRates, normalizeRates, readAmount } from '../src/utils/exchangeRates.mjs';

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


test('concurrent quote consumers share one anonymous request; a single cancellation does not poison it', async()=>{
  const first = new AbortController();
  let calls=0, send;
  const provider=async (url, options)=>{
    calls++;
    assert.equal(url,'https://open.er-api.com/v6/latest/USD');
    assert.notEqual(options.signal,first.signal);
    assert.equal(options.credentials,'omit');
    assert.equal(options.referrerPolicy,'no-referrer');
    return new Promise(resolve=>{send=resolve});
  };
  const closed=loadExchangeRates(first.signal,provider);
  const kept=loadExchangeRates(undefined,provider);
  await Promise.resolve();
  const reason=new Error('Closed the converter');
  first.abort(reason);
  await assert.rejects(closed,reason);
  const seconds=Math.floor(Date.now()/1000);
  send(Response.json({...fixture,time_last_update_unix:seconds,time_next_update_unix:seconds+300}));
  const next=await kept;
  assert.deepEqual(await loadExchangeRates(undefined,provider),next);
  assert.equal(calls,1);
});

test('a failed shared quote round allows one later retry instead of returning stale invented data',async()=>{
  let calls=0;
  const provider=async()=>{
    calls++;
    if(calls===1)return new Response(null,{status:429});
    return Response.json({...fixture,time_last_update_unix:Math.floor(Date.now()/1000)});
  };
  const failed=await Promise.allSettled([loadExchangeRates(undefined,provider),loadExchangeRates(undefined,provider)]);
  assert.deepEqual(failed.map(x=>x.status),['rejected','rejected']);
  assert.equal(calls,1);
  assert.ok((await loadExchangeRates(undefined,provider)).rates.USD===1);
  assert.equal(calls,2);
});

test('reference cache does not treat an old provider timestamp as current',()=>{
  const day=86_400_000;
  const hour=3_600_000;
  const next = { ...fixture, time_next_update_unix: (now+day)/1000 };
  assert.equal(normalizeRates(next,now).expires,now+day);
  assert.equal(normalizeRates({...next,time_last_update_unix:(now-47*hour)/1000},now).expires,now+hour);
  assert.equal(normalizeRates({...next,time_last_update_unix:(now-72*hour)/1000},now).expires,now+hour);
});
