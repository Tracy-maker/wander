import assert from 'node:assert/strict';
import {test} from 'node:test';
import {currencyDecimals,formatReferenceCurrency} from '../src/utils/tripCurrency.ts';
import {money} from '../src/utils/tripPlan.mjs';

test('reference currency uses the displayed code and preserves the previous locale and precision',()=>{
 for(const [currency,amount] of [['AUD',1234.56],['JPY',124.5],['KWD',-0.234],['IDR',0]] as const){
  const previous=new Intl.NumberFormat('en-AU',{style:'currency',currency,currencyDisplay:'code'}).format(amount);
  assert.equal(formatReferenceCurrency(amount,currency),previous);
 }
});
test('reference estimates do not convert or alter the stored ledger minor units',()=>{
 assert.match(formatReferenceCurrency(12.5,'AUD'),/12\.50/);
 assert.equal(money(1250,'AUD').replace(/[^0-9.]/g,''),'12.50');
 assert.equal(currencyDecimals('IDR'),2);
});
