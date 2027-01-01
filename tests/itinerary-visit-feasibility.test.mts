import test from 'node:test';
import assert from 'node:assert/strict';
import {isThemeParkVisit,visitDurationMinutes,visitPlanningWindow,visitWindow,visitTransfer,cachedVisitHours,cachedVisitTransfer,type VisitActivity} from '../src/utils/itineraryVisitFeasibility.ts';
const place=(title:string,category:string,latitude:number,longitude:number):VisitActivity=>({title,category,place:{id:title,name:title,latitude,longitude}});
test('shared feasibility labels visit duration and planning daylight separately from sourced hours',()=>{
 const museum=place('Museum','Museum',48.85,2.35);
 const disney=place('Disney Adventure World','Sightseeing',48.87,2.78);
 const food=place('Dinner','Food',48.85,2.34);
 assert.equal(visitDurationMinutes(museum),90);
 assert.equal(isThemeParkVisit(disney),true);
 assert.equal(visitDurationMinutes(disney),360);
 assert.equal(visitDurationMinutes(food),60);
 assert.deepEqual(visitPlanningWindow(museum),{opens:540,closes:1080});
 assert.deepEqual(visitWindow(museum),{opens:540,closes:1080,checked:false});
 assert.deepEqual(visitWindow(museum,{opens:'10:00',closes:'17:30',url:'https://example.com/hours'}),{opens:600,closes:1050,checked:true});
 assert.deepEqual(visitWindow(museum,{opens:'22:00',closes:'05:00',url:'https://example.com/hours'}),{opens:540,closes:1080,checked:false});
 assert.deepEqual(visitPlanningWindow(food),{opens:420,closes:1260});
});
test('unknown nearby route receives only a planning buffer and distant unverified links are flagged',()=>{
 const a=place('A','Activity',48.85,2.35),b=place('B','Activity',48.85,2.34),far=place('Far','Activity',48.87,2.78);
 assert.deepEqual(visitTransfer(a,b),{minutes:20,unknown:true,far:false});
 assert.deepEqual(visitTransfer(a,far),{minutes:20,unknown:true,far:true});
 assert.deepEqual(visitTransfer(a,far,128.1),{minutes:129,unknown:false,far:false});
 assert.deepEqual(visitTransfer(undefined,b),{minutes:0,unknown:false,far:false});
 assert.equal(cachedVisitHours(a,null,'2027-01-01','2027-01-02'),undefined);
 assert.equal(cachedVisitTransfer(a,b,null,'2027-01-02','Walk'),undefined);
});
