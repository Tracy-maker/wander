import {test} from 'node:test';
import assert from 'node:assert/strict';
import {clockAtmosphere} from '../src/utils/clockAtmosphere.ts';
import {WORLD_CITIES} from '../src/utils/worldTime.mjs';

const tokyo=WORLD_CITIES.find(city=>city.name==='Tokyo')!;
const london=WORLD_CITIES.find(city=>city.name==='London')!;

test('Clock chapter derives all four phases from a selected city and preserves actual local time',()=>{
 const check=(iso:string,phase:string,minute:number)=>assert.deepEqual(clockAtmosphere(new Date(iso),tokyo),{phase,minute,city:'Tokyo'});
 check('2026-03-20T21:05:00Z','dawn',365);
 check('2026-03-20T03:00:00Z','day',720);
 check('2026-03-20T09:08:00Z','dusk',1088);
 check('2026-03-20T15:00:00Z','night',0);
 assert.deepEqual(clockAtmosphere(new Date('2026-03-20T09:08:00Z'),london),{phase:'day',minute:548,city:'London'});
});

test('Clock chapter uses IANA zone DST, not a fixed offset; unidentified device uses its own civil time',()=>{
 assert.equal(clockAtmosphere(new Date('2026-07-01T08:00:00Z'),london).minute,540);
 assert.equal(clockAtmosphere(new Date('2026-01-01T08:00:00Z'),london).minute,480);
 const device=new Date(2026,1,2,18,25);
 assert.deepEqual(clockAtmosphere(device),{phase:'dusk',minute:1105,city:'Your local time'});
});
