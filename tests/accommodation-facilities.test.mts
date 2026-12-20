import {test} from 'node:test';
import assert from 'node:assert/strict';
import {accommodationFacilityStatus,readOsmAccommodationFacilities} from '../src/utils/accommodationFacilities.ts';

test('missing, limited, ambiguous, and stale facility evidence remains unknown',()=>{
 const mapped=readOsmAccommodationFacilities({internet_access:'wlan',wheelchair:'limited',shower:'no'});
 assert.equal(accommodationFacilityStatus(mapped,'wifi'),'yes');
 assert.equal(accommodationFacilityStatus(mapped,'wifi',true),'unknown');
 assert.equal(accommodationFacilityStatus(mapped,'wheelchair'),'unknown');
 assert.equal(accommodationFacilityStatus(mapped,'shower'),'no');
 assert.equal(accommodationFacilityStatus(undefined,'wifi'),'unknown');
 assert.equal(readOsmAccommodationFacilities({internet_access:'yes',wheelchair:'designated',shower:'unknown'}),undefined);
});
