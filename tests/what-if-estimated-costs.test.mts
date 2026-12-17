import assert from 'node:assert/strict';
import test from 'node:test';
import {compareEstimatedCosts} from '../src/utils/exchangeRates.ts';

const now=1_800_000_000_000;
const quote=Object.freeze({rates:Object.freeze({USD:1,AUD:1.5,JPY:150}),updated:now-1000,expires:now+1000});
const jpy=Object.freeze([{amount:3000,currency:'JPY'},{amount:2,currency:'AUD'}]);
const aud=Object.freeze([{amount:20,currency:'AUD'}]);

test('estimated options share one quote and do not mutate the original prices',()=>{
 assert.deepEqual(compareEstimatedCosts(quote,jpy,aud,'AUD',now),
  {status:'ok',before:32,after:20,currency:'AUD',rateUpdatedAt:quote.updated});
 assert.equal(jpy[0].currency,'JPY');
 assert.deepEqual(compareEstimatedCosts(null,[{amount:0,currency:'AUD'}],aud,'AUD',now),
  {status:'ok',before:0,after:20,currency:'AUD',rateUpdatedAt:null});
});
test('unpriced items and missing or expired FX are never treated as zero',()=>{
 for(const amount of [null,-1,Infinity])assert.equal(compareEstimatedCosts(quote,[{amount,currency:'AUD'}],aud,'AUD',now).status,'unknown-price');
 assert.equal(compareEstimatedCosts(quote,[],aud,'AUD',now).status,'unknown-price');
 for(const snapshot of [null,{...quote,expires:now},{...quote,updated:now-49*3600_000},{...quote,rates:{USD:1,AUD:1.5}}])
  assert.equal(compareEstimatedCosts(snapshot,jpy,aud,'AUD',now).status,'unknown-rate');
});
