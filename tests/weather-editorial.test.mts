import {test} from 'node:test';
import assert from 'node:assert/strict';
import {weekStory,editorialPacking} from '../src/utils/weatherEditorial.ts';
const current={time:'2026-12-23T08:00',temperature:18,feelsLike:16,wind:18,code:61};
const days=[{date:'2026-12-23',high:22,low:14,rain:100,uv:1.1,code:61},{date:'2026-12-24',high:17,low:14,rain:100,code:61},{date:'2026-12-29',high:39,low:17,rain:8,uv:9,code:0}];
test('week prose describes the actual dates and changes, not invented weather',()=>{
 const s=weekStory(days,'2026-12-23');
 assert.equal(s.heading,'Cool and wet, then much warmer.');
 assert.match(s.detail,/today and Thursday/);
 assert.match(s.detail,/Tuesday looks especially hot/);
});
test('selected day packing uses that day’s weather, not current rain, wind or UV',()=>{
 const w={current,days};
 const now=editorialPacking(w,null);
 assert.equal(now.band,'Cool'); assert.match(now.facts.join(' '),/14–22°C.*100%.*1.1/);
 assert.ok(now.bring.includes('Compact umbrella'));
 const future=editorialPacking(w,days[2]);
 assert.equal(future.band,'Very hot');assert.match(future.facts.join(' '),/17–39°C.*8%.*9.0/);
 assert.ok(!future.bring.includes('Compact umbrella'));assert.match(future.sun,/SPF 50\+/);
 assert.match(future.plan,/drink water regularly.*heat warnings/);
});
test('missing metrics remain unknown and lightning, ice and strong winds retain precautions',()=>{
 const storm=editorialPacking({current,days}, {date:'2026-12-24',code:95});
 assert.equal(storm.band,'Temperature unknown');assert.equal(storm.facts.length,0);assert.match(storm.intro,/not lightning protection/);assert.match(storm.plan,/seek shelter/);
 const ice=editorialPacking({current,days}, {date:'2026-12-24',code:67,high:-3,low:-7});
 assert.ok(ice.wear.includes('Waterproof boots with good grip'));assert.match(ice.plan,/slippery surfaces/);
 const wind=editorialPacking({current:{...current,wind:40},days},null);
 assert.ok(wind.bring.includes('Waterproof hood instead of an umbrella'));
});
