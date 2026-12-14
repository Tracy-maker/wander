import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadWeeklyQuotes, trendSummary, weekDates, weeklyQuotes} from '../src/utils/exchangeTrend.mjs';

test('week includes today and six preceding calendar days across the year boundary',()=>{
 assert.deepEqual(weekDates(new Date(2027,0,3,12)),['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03']);
});
test('history only includes matching, positive quoted rates and does not fill gaps',()=>{
 const days=weekDates(new Date(2027,0,3,12));
 const quote=(date,rate,base='AUD')=>({date,base,quote:'USD',rate});
 const rows=weeklyQuotes([quote(days[5],.75),quote(days[3],.6),quote(days[2],0),quote(days[1],.01,'CAD'),quote('2027-01-05',.8)],'AUD','USD',days);
 assert.deepEqual(rows.map(x=>x.rate),[null,null,null,.6,null,.75,null]);
 const z=trendSummary(rows);
 assert.equal(z.latest.date,days[5]);
 assert.equal(z.previous.date,days[3]);
 assert.equal(z.change,25);
 assert.equal(z.low,.6);
 assert.equal(z.high,.75);
});
test('history requests only public currency codes and date range, and no quote is a valid result',async()=>{
 const days=weekDates(new Date(2027,0,3,12));
 let req;
 const r=await loadWeeklyQuotes('CAD','AUD',days,undefined,async (url,options)=>{
  req={url:new URL(url),options};return {status:404,ok:false};
 });
 assert.deepEqual([...req.url.searchParams], [['base','CAD'],['quotes','AUD'],['from',days[0]],['to',days[6]]]);
 assert.equal(req.options.credentials,'omit');
 assert.ok(r.every(x=>x.rate===null));
});
