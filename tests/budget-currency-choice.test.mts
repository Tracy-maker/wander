import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deviceBudgetCurrency,originBudgetCurrency,selectedBudgetCurrency,supportedBudgetCurrency} from '../src/utils/budgetCurrencyChoice.ts';
import {LOCAL_CURRENCIES} from '../src/utils/tripCurrency.ts';
test('confirmed departure-country recommendations reuse the global currency resolver without hardcoded origin cities',()=>{
 for(const [origin,code] of [['Berlin, Germany','EUR'],['Cairo, Egypt','EGP'],['Nairobi, Kenya','KES'],['Dalian, China','CNY'],['Tokyo, Japan','JPY'],['Melbourne, Australia','AUD'],['George Town, Cayman Islands','KYD'],['St Helier, Jersey','GBP']]){
  assert.equal(originBudgetCurrency(origin),code,origin);
 }
 assert.equal(originBudgetCurrency(''), '');assert.equal(originBudgetCurrency('Unknown'), '');assert.equal(originBudgetCurrency('Germany'), '');
});
test('an explicit supported code takes precedence independent of departure changes; unknown currency is not silently re-denominated',()=>{
 for(const currency of LOCAL_CURRENCIES)assert.equal(selectedBudgetCurrency(currency,'Berlin, Germany'),currency);
 assert.equal(selectedBudgetCurrency('KES','Tokyo, Japan'),'KES');
 assert.equal(selectedBudgetCurrency('','Berlin, Germany'),'EUR');
 assert.equal(selectedBudgetCurrency('','Unknown'),'');
 assert.equal(selectedBudgetCurrency('XYZ','Berlin, Germany'),'');
 assert.equal(supportedBudgetCurrency('XYZ'),'');
});
test('device currency requires the explicit source and a supported matching country/currency; network and mismatches cannot supply a budget code',()=>{
 assert.equal(deviceBudgetCurrency({source:'device location',country:'DE',currency:'EUR'}),'EUR');
 assert.equal(deviceBudgetCurrency({source:'device location',country:'EG',currency:'EGP'}),'EGP');
 assert.equal(deviceBudgetCurrency({source:'device location',country:'KE',currency:'KES'}),'KES');
 for(const row of [{source:'approximate network location',country:'DE',currency:'EUR'},{source:'device location',country:'DE',currency:'AUD'},{source:'device location',country:'ZZ',currency:'XYZ'},{source:'device location',currency:'EUR'},{country:'DE',currency:'EUR'},null]){
  assert.equal(deviceBudgetCurrency(row),'');
 }
});
