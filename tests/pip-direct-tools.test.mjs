import {test} from 'node:test';
import assert from 'node:assert/strict';
import {directClock,directExchangeRate,globalClock,looksLikeToolCall} from '../src/utils/pipDirectTools.mjs';
const date=new Date('2026-12-07T12:00:00Z');
test('explicit time questions work without a model',()=>{assert.match(directClock('What time is it in Tokyo?',date).text,/9:00\s*pm/i);assert.match(directClock('东京现在几点了？',date).text,/21:00/);assert.match(directClock('What is the local time in New York?',date).text,/7:00\s*am/i);});
test('does not intercept general or ambiguous requests',()=>{for(const q of ['Plan a trip to Tokyo','What time is it in Atlantis?','Tokyo weather','What time is it in Tokyo and London?'])assert.equal(directClock(q,date),null);});

test('natural time phrasing, curly apostrophes, and city-first questions work offline',()=>{
 for(const q of ["what's the time now in melbourne","What’s the current time in Melbourne?","What's Melbourne time?","What time is it right now in Melbourne?"]){
 const r=directClock(q,date);assert.match(r.text,/11:00\s*pm/i);assert.match(r.text,/Melbourne/);assert.doesNotMatch(r.text,/quota|tool/);
 }
 assert.equal(directClock('What time is it?',date,{allowDevice:false}),null);
});
test('non-curated cities reuse the natural time matcher',async()=>{
 const r=await globalClock("what's the time now in Dalian",{date,fetcher:async()=>({ok:true,json:async()=>({results:[{name:'Dalian',timezone:'Asia/Shanghai',country:'China'}]})})});
 assert.match(r.text,/8:00\s*pm/i);assert.match(r.text,/Dalian/);
});
test('detect pseudo calls but leave ordinary conversational text alone',()=>{
 assert.equal(looksLikeToolCall('{"tool":"get_current_time","arguments":{"city":"Melbourne"}}'),true);
 assert.equal(looksLikeToolCall("It's 9:00 pm in Melbourne."),false);
});

test('Pip converts an explicit pair using the same dated reference rates as Currency',async()=>{
 const rates=async()=>({rates:{USD:1,AUD:1.5,IDR:15000},updated:Date.parse('2026-12-12'),expires:Date.parse('2026-12-13')});
 const en=await directExchangeRate('Convert 100 AUD to IDR',{rates});
 assert.match(en.text,/100 AUD ≈ 1,000,000 IDR.*2026-12-12/);
 assert.equal(en.to,'/currency');
 assert.equal(en.exchangeRateSource,true);
 const zh=await directExchangeRate('100澳元换多少印尼盾',{rates});
 assert.match(zh.text,/1,000,000 IDR.*实际到账/);
 assert.equal(zh.exchangeRateSource,true);
 assert.match((await directExchangeRate('Exchange rate AUD to IDR',{rates})).text,/1 AUD ≈ 10,000 IDR/);
 const unavailable=await directExchangeRate('Convert 100 ZZZ to IDR',{rates});
 assert.match(unavailable.text,/couldn’t verify/);
 assert.equal(unavailable.exchangeRateSource,undefined);
 assert.match((await directExchangeRate('Convert 100 AUD to IDR',{rates:async()=>{throw Error('Rate unavailable');}})).text,/couldn’t verify/);
 assert.equal(await directExchangeRate('Which country uses AUD?',{rates:()=>assert.fail('Not a conversion')}),null);
});

test('Pip labels older rates in English and Chinese rather than implying a current conversion',async()=>{
 const rates=async()=>({rates:{USD:1,AUD:1.5,IDR:15000},updated:Date.now()-72*3_600_000,expires:Date.now()+3_600_000});
 assert.match((await directExchangeRate('Convert 100 AUD to IDR today',{rates})).text,/more than 48 hours old/);
 assert.match((await directExchangeRate('100澳元换多少印尼盾',{rates})).text,/已超过 48 小时/);
});
