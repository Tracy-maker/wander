import assert from 'node:assert/strict';
import {test} from 'node:test';
import {officialNearbyAttractions} from '../src/utils/officialNearbyAttractions.ts';
import {discoverPlaces} from '../server/discovery.mts';

test('Rurrenabaque official viewpoint survives open source outage without inventing price or geography',async t=>{
 const fetch=globalThis.fetch;
 globalThis.fetch=async()=>{throw Error('Offline test excludes all external sources.');};
 t.after(()=>{globalThis.fetch=fetch;});
 const point={lat:-14.442,lng:-67.528};
 const [reviewed]=officialNearbyAttractions(point,10);
 assert.equal(reviewed?.id,'official:bolivia:mirador-la-cruz');
 assert.equal(reviewed?.admission,'unknown');
 assert.equal(officialNearbyAttractions({lat:-14.40,lng:-67.528},1).length,0);
 const out=await discoverPlaces({city:'Rurrenabaque',type:'attractions',...point,radius:10});
 assert.equal(out.places.some(p=>p.id===reviewed.id),true);
});
