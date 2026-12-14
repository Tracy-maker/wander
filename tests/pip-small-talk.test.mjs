import {test} from 'node:test';
import assert from 'node:assert/strict';
import {smallTalk,smallTalkRotationKey,travelJokeLanguage} from '../src/utils/pipSmallTalk.mjs';

test('Pip rotates through travel jokes without repeating within a language cycle',()=>{
 for(const question of ['Tell me a travel joke','讲个旅行笑话']){
  const texts=Array.from({length:6},(_,i)=>smallTalk(question,undefined,i)?.text);
  assert.ok(texts.every(Boolean));
  assert.equal(new Set(texts).size,6);
  assert.equal(smallTalk(question,undefined,6)?.text,texts[0]);
 }
 assert.equal(travelJokeLanguage('Another travel joke, please!'), 'en');
 assert.equal(travelJokeLanguage('再来一个笑话'), 'zh');
 assert.equal(travelJokeLanguage('one more'),null);
 assert.equal(travelJokeLanguage('Plan a three-day trip to Melbourne'),null);
});

test('Pip varies greetings and check-ins without swallowing trip questions',()=>{
 for(const q of ['Hello, Pip!', '你好，Pip！', 'How are you?', '你今天怎么样？']){
  const replies=Array.from({length:3},(_,i)=>smallTalk(q,undefined,i)?.text);
  assert.ok(replies.every(Boolean),q);
  assert.equal(new Set(replies).size,3,q);
  assert.equal(smallTalk(q,undefined,3)?.text,replies[0]);
 }
 assert.equal(smallTalkRotationKey('Hi'),smallTalkRotationKey('Hello, Pip!'));
 assert.equal(smallTalkRotationKey('Hi'),smallTalkRotationKey('你好，Pip！'));
 assert.equal(smallTalk('你好！',undefined,1)?.text,'Hi there! What’s on your mind?');
 assert.notEqual(smallTalkRotationKey('Hi'),smallTalkRotationKey('How are you?'));
 assert.equal(smallTalk('Hello, Pip! Plan a trip to Tokyo.'),null);
});

test('Surprise me cycles through different offline ideas and returns only to real app routes',()=>{
 for(const question of ['Surprise me!','给我个惊喜']){
  const first=Array.from({length:6},(_,i)=>smallTalk(question,undefined,i));
  assert.equal(new Set(first.map(x=>x.text)).size,6);
  assert.ok(first.every(x=>['/attractions','/attractions?view=food','/events'].includes(x.to)));
  assert.equal(smallTalk(question,undefined,6).text,first[0].text);
  assert.equal(smallTalk(question,undefined,-1).text,first[0].text);
 }
 assert.equal(smallTalkRotationKey('surprise me!'),'surpriseEn');
 assert.equal(smallTalkRotationKey('给我个惊喜！'),'surpriseZh');
});
