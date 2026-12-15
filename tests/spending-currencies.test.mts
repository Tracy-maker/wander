import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveSpendingCurrencies} from '../src/utils/spendingCurrencies.ts';

type Inputs = Parameters<typeof resolveSpendingCurrencies>[0];
const day='2028-04-12',priorDate='2028-04-11';
const AUD={code:'AUD'},IDR={code:'IDR'};
const resolve=(changes:Partial<Inputs>={})=>resolveSpendingCurrencies({
 day,priorDate,suggestions:[],priorSuggestions:[],trackerChoices:{},paymentChoice:null,expenses:[],defaultCurrency:'AUD',...changes,
});

test('a mixed-currency travel date requires a payment choice without resetting the tracker',()=>{
 const mixed={suggestions:[AUD,IDR],trackerChoices:{[day]:'IDR'},expenses:[{day,currency:'AUD'}]};
 assert.deepEqual(resolve(mixed),{trackerCurrency:'IDR',paidCurrency:'',multipleCurrencies:true});
 assert.equal(resolve({...mixed,paymentChoice:{date:day,code:'AUD'}}).paidCurrency,'AUD');
 assert.equal(resolve({...mixed,paymentChoice:{date:priorDate,code:'AUD'}}).paidCurrency,'');
});

test('tracking limits carry forward on a continuing trip or when both days have no plan',()=>{
 assert.equal(resolve({suggestions:[IDR],priorSuggestions:[AUD,IDR],trackerChoices:{[priorDate]:'IDR'}}).trackerCurrency,'IDR');
 assert.equal(resolve({suggestions:[IDR],priorSuggestions:[AUD],trackerChoices:{[priorDate]:'JPY'}}).trackerCurrency,'AUD');
 assert.equal(resolve({trackerChoices:{[priorDate]:'JPY'}}).trackerCurrency,'JPY');
 assert.equal(resolve({trackerChoices:{[priorDate]:'JPY',[day]:'EUR'}}).trackerCurrency,'EUR');
});

test('payment defaults use the last supported receipt on the day, a single suggestion, then the configured currency',()=>{
 assert.equal(resolve({suggestions:[IDR],expenses:[{day,currency:'AUD'},{day,currency:'JPY'},{day,currency:'XXX'},{day:priorDate,currency:'EUR'}]}).paidCurrency,'JPY');
 assert.equal(resolve({suggestions:[IDR]}).paidCurrency,'IDR');
 assert.equal(resolve().paidCurrency,'AUD');
 assert.deepEqual(resolve({defaultCurrency:''}),{trackerCurrency:'',paidCurrency:'',multipleCurrencies:false});
});
