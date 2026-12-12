import {test} from 'node:test';
import assert from 'node:assert/strict';
import {smallTalk,travelJokeLanguage} from '../src/utils/pipSmallTalk.mjs';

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
 assert.equal(smallTalk('How are you?',undefined,4)?.text,smallTalk('How are you?')?.text);
});
