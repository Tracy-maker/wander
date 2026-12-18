import assert from 'node:assert/strict';
import {test} from 'node:test';
import {planEventSources,validateEvents} from '../server/events/providers.mts';
import {quebecTourismName} from '../server/events/quebec-tourism.mts';

const now=new Date('2026-12-18T18:00:00Z');
const data={city:'Montreal',country:'CA',zone:'America/Toronto',lat:45.5088,lng:-73.5674,from:'2027-01-01',to:'2027-01-01',eventSubdivision:'CA-QC'};
const witness=(q:Record<string,unknown>, date=now)=>planEventSources(validateEvents(q),{},date).find(p=>p.name===quebecTourismName);
test('one official provincial snapshot returns organiser-confirmed dates in two real cities',async()=>{
 const first=await witness(data)?.run();
 assert.equal(first&&!Array.isArray(first)&&first.events[0]?.venue,'Salle Wilfrid-Pelletier');
 const other=await witness({...data,city:'Sutton',lat:45.105,lng:-72.555,from:'2027-02-13',to:'2027-02-13'})?.run();
 assert.equal(other&&!Array.isArray(other)&&other.events[0]?.venue,'Mont SUTTON');
 for(const bad of [{eventSubdivision:'CA-ON'},{city:'Toronto',lat:43.65,lng:-79.38},
  {city:'Sutton'},{zone:'America/Vancouver'},{from:'2027-01-02',to:'2027-01-02'}])
  assert.equal(witness({...data,...bad}),undefined);
 assert.equal(witness(data,new Date('2026-12-28T06:00:00Z')),undefined);
});
