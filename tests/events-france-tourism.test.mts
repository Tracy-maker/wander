import test from 'node:test';
import assert from 'node:assert/strict';
import {createEventsService} from '../server/events/index.mts';
import {planEventSources,validateEvents} from '../server/events/providers.mts';
import {franceTourismBatch,franceTourismName} from '../server/events/france-tourism.mts';
import snapshot from '../server/events/data/france-tourism-events.json' with {type:'json'};

const now=new Date(snapshot.checkedOn+'T14:00:00Z');
const first=snapshot.events.find(event=>event.city==='Nancy'&&event.title.includes('Rod Barthet'));
if(!first)throw Error('Expected a published Nancy event');
const input={city:'Nancy, France',country:'FR',zone:'Europe/Paris',lat:48.693056,lng:6.179444,from:'2027-01-22',to:'2027-01-22'};

test('a published Nancy concert appears through the real planner and gateway without a provider request',async t=>{
 t.mock.timers.enable({apis:['Date'],now});
 const discover=createEventsService({plan:range=>planEventSources(range,{}).filter(job=>job.name===franceTourismName)});
 const result=await discover(input);
 const event=result.events.find(row=>row.id==='datatourisme:'+first.id);
 assert.equal(event?.start,'2027-01-22');
 assert.equal(event?.end,'2027-01-22');
 assert.equal(event?.source,franceTourismName);
 assert.equal(event?.cost,'unknown');
 assert.equal(event?.url,'');
 assert.equal(event?.publisherWebsite,first.url);
 assert.match(event?.caution??'',/DESTINATION NANCY.*Licence Ouverte/);
 assert.equal(result.limitedScope,true);
});

test('snapshot does not spread across distant namesakes, past dates or expired review',()=>{
 for(const mismatch of [{country:'US'},{zone:'UTC'},{lat:40},{city:'Paris'},{from:'2027-02-15',to:'2027-02-18'}]){
  assert.equal(franceTourismBatch(validateEvents({...input,...mismatch}),now).events.length,0);
 }
 assert.equal(franceTourismBatch(validateEvents(input),new Date('2027-01-21T08:00:00Z')).events.length,0);
 assert.equal(franceTourismBatch(validateEvents(input),new Date('2027-01-23T08:00:00Z')).events.length,0);
 assert.ok(new Set(snapshot.events.map(row=>row.city)).size>=10);
});

test('the reviewed national refresh returns five exact city/date matches through the gateway',async t=>{
 t.mock.timers.enable({apis:['Date'],now});
 const discover=createEventsService({plan:range=>planEventSources(range,{}).filter(job=>job.name===franceTourismName)});
 for(const [city,date] of [['Aspet','2026-12-22'],['Aurignac','2026-12-20'],
  ['Moyenmoutier','2026-12-28'],['Pennedepie','2026-12-25'],['Saint-Setiers','2027-01-31']]){
  const row=snapshot.events.find(event=>event.city===city&&event.date===date);
  assert.ok(row,city);
  const result=await discover({city:city+', France',country:'FR',zone:'Europe/Paris',
   lat:row.lat,lng:row.lng,from:date,to:date});
  assert.equal(result.events.filter(e=>e.id==='datatourisme:'+row.id&&e.start===date&&e.end===date).length,1,city);
 }
});
