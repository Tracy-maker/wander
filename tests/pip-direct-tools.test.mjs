import {test} from 'node:test';
import assert from 'node:assert/strict';
import {directClock,globalClock,looksLikeToolCall} from '../src/utils/pipDirectTools.mjs';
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
