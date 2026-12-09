import test from 'node:test';import assert from 'node:assert/strict';import {smallTalk,quickReplies} from '../src/utils/pipSmallTalk.mjs';
test('quick replies work offline and travel requests remain delegated',()=>{for(const q of quickReplies)assert.ok(smallTalk(q)?.text);assert.ok(smallTalk('你好'));assert.equal(smallTalk('Surprise me!').to,'/attractions');assert.equal(smallTalk('What is the weather in Melbourne?'),null);});

test('Pip character food preferences work offline without intercepting real food searches',()=>{for(const q of ["what's your favourite food","What’s your favorite food?","What is your favourite food, Pip?","你喜欢吃什么？"])assert.ok(smallTalk(q)?.text);assert.equal(smallTalk('What food should I eat in Melbourne?'),null);});
