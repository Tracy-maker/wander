import {test} from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/trip-location.mjs';

function response() {
  return {
    code: 0,
    headers: {},
    payload: undefined,
    setHeader(key, value) { this.headers[key] = value; },
    status(code) { this.code = code; return this; },
    json(payload) { this.payload = payload; return this; },
  };
}

test('deployed trip-location entry preserves HTTP method, cache policy, and success response', async () => {
  const invalid = await handler({method: 'POST'}, response());
  assert.equal(invalid.code, 405);
  assert.equal(invalid.headers['X-Wander-API-Version'], '1');
  assert.equal(invalid.headers['Cache-Control'], 'private, no-store');
  assert.deepEqual(invalid.payload, {message: 'GET required.'});

  const valid = await handler({
    method: 'GET',
    query: {},
    headers: {
      'x-vercel-ip-country': 'JP',
      'x-vercel-ip-latitude': '35.68',
      'x-vercel-ip-longitude': '139.69',
      'x-vercel-ip-city': 'Tokyo',
    },
  }, response());
  assert.equal(valid.code, 200);
  assert.equal(valid.headers['Cache-Control'], 'private, no-store');
  assert.deepEqual(valid.payload, {
    country: 'JP', currency: 'JPY', source: 'approximate network location',
    lat: 35.68, lng: 139.69, label: 'Tokyo, JP',
  });
});
