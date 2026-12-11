import test from 'node:test';
import assert from 'node:assert/strict';
import {buildOfflineTrip} from '../src/utils/offlineItinerary.mjs';
const pin={id:'park',name:'Lake & Gardens',latitude:-37.79,longitude:144.95};
const plan={name:'Offline <trip> & notes',destination:'大连 / Dalian',currency:'CNY',budget:200,startDate:'2027-09-30',accommodation:'Inn <12>',transport:'Bus at noon',conversation:[{role:'You',text:'Private chat should not be exported'}],days:[
 {items:[{title:'Walk',time:'09:00',place:pin,estimate:0}]},{items:[{title:'Lunch <script>alert(1)</script>',time:'12:00',estimate:null}]}
]};
test('the offline file includes every day, distinct confirmed coordinates and optional notes, without a network dependency',()=>{
 const {filename,html}=buildOfflineTrip(plan,[{...pin,address:'10 Lake St'}]);
 assert.equal(filename,'WanderWhiz-大连-Dalian-2027-09-30.html');
 for(const value of ['2027-09-30','2027-10-01','Inn &lt;12&gt;','Bus at noon','Lake &amp; Gardens','10 Lake St','-37.79000, 144.95000','Not confirmed','CNY 0','Cost to confirm'])assert.ok(html.includes(value),value);
 assert.ok(!html.includes('Private chat should not be exported'));
 assert.doesNotMatch(html,/<script|https?:|\b(?:src|href)=/i);
 assert.match(html,/default-src 'none'/);
});
test('stale saved-address records and unconfirmed coordinates are not asserted',()=>{
 const {html}=buildOfflineTrip(plan,[{...pin,latitude:38,address:'Old location'}]);
 assert.ok(!html.includes('Old location'));
 assert.throws(()=>buildOfflineTrip({...plan,days:[]}),/Invalid itinerary/);
});

test('offline overview uses confirmed stop numbers and does not invent a segment through a missing stop',()=>{
 const items=[
  {title:'West end',time:'09:00',place:{id:'west',name:'West end',latitude:0,longitude:179.8},estimate:0},
  {title:'East end',time:'10:00',place:{id:'east',name:'East end',latitude:.1,longitude:-179.8},estimate:0},
  {title:'Decide later',time:'11:00',estimate:0},
  {title:'Return',time:'12:00',place:{id:'west',name:'West end',latitude:0,longitude:179.8},estimate:0},
 ];
 const {html}=buildOfflineTrip({...plan,days:[{items}]});
 assert.match(html,/<svg class="stop-diagram"/);
 assert.match(html,/1\. West end · 4\. Return/);
 assert.match(html,/2\. East end/);
 assert.doesNotMatch(html,/<title>3\. Decide later/);
 assert.equal((html.match(/<line class="stop-path"/g)||[]).length,1);
 assert.doesNotMatch(html,/\b(?:src|href)=|https?:|<script/i);
});
