import test from 'node:test';import assert from 'node:assert/strict';import {smallTalk,quickReplies,offlineMoodReply} from '../src/utils/pipSmallTalk.mjs';
test('quick replies work offline and travel requests remain delegated',()=>{for(const q of quickReplies)assert.ok(smallTalk(q)?.text);assert.ok(smallTalk('你好'));const reply=smallTalk('Surprise me!');assert.ok(reply&&'to' in reply);assert.equal(reply.to,'/attractions');assert.equal(smallTalk('What is the weather in Melbourne?'),null);});

test('Pip character food preferences work offline without intercepting real food searches',()=>{for(const q of ["what's your favourite food","What’s your favorite food?","What is your favourite food, Pip?","你喜欢吃什么？"])assert.ok(smallTalk(q)?.text);assert.equal(smallTalk('What food should I eat in Melbourne?'),null);});

test('a failed chat can respond empathetically to the reported mood without faking live AI',()=>{
 for(const q of ['but i am blue',"I'm feeling a bit sad today",'我今天有点难过']){assert.ok(offlineMoodReply(q));assert.equal(smallTalk(q),null);}
 for(const q of ['I am blue because of my costume','What is the weather?','I want to die','What is Blue Mountains like?'])assert.equal(offlineMoodReply(q),null);
});
