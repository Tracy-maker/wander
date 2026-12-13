import assert from 'node:assert/strict';
import {test} from 'node:test';
import {renderDataQualityDashboard} from '../scripts/data-quality-dashboard.mts';
const base={cityLabel:'Melbourne <img src=x>',asOf:'2026-12-14',catalogue:[],operations:[]};
test('dashboard shows no measurement rather than invented success and renders offline',()=>{
 const html=renderDataQualityDashboard(base);
 assert.match(html,/No catalogue measurements were supplied/);
 assert.match(html,/No service measurements were supplied/);
 assert.match(html,/Not measured/);
 assert.match(html,/Melbourne &lt;img src=x&gt;/);
 assert.doesNotMatch(html,/<script|<img|https?:\/\//i);
 assert.match(html,/default-src 'none'/);
});
test('dashboard reports supplied measures and never echoes raw input detail',()=>{
 const html=renderDataQualityDashboard({...base,catalogue:[{kind:'place',name:'PRIVATE_MARKER',source:'OpenStreetMap',city:'Melbourne',countryCode:'AU',latitude:-37.81,longitude:144.96,observedAt:'2026-12-13T10:00:00Z'}],operations:[{service:'Pip',outcome:'ok',elapsedMs:50,message:'PRIVATE_MARKER'},{service:'Pip',outcome:'timeout',elapsedMs:150}]});
 assert.match(html,/100\.0% structurally complete/);
 assert.match(html,/50\.0% <small>\(1\/2\)/);
 assert.match(html,/150 ms/);
 assert.doesNotMatch(html,/PRIVATE_MARKER|144\.96/);
});

test('a single Food or Events observation is a count, not a service rate',()=>{
 const html=renderDataQualityDashboard({...base,operations:[{service:'Food',outcome:'ok',elapsedMs:32},{service:'Events',outcome:'unverified',elapsedMs:58}]});
 assert.match(html,/Food<\/th><td>1<\/td><td>Single observation <small>\(1\/1\)/);
 assert.match(html,/Events<\/th><td>1<\/td><td>Single observation <small>\(0\/1\)/);
 assert.doesNotMatch(html,/(100|0)\.0%/);
});
