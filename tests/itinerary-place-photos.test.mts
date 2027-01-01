import test from 'node:test';
import assert from 'node:assert/strict';
import {itineraryPhotoForStop} from '../src/utils/itineraryPlacePhotos.ts';
import type {EditableActivity} from '../src/utils/pipItinerary.ts';
import type {GuidePlace} from '../src/utils/eventCities.ts';

const city={lat:48.8566,lng:2.3522};
const stop:EditableActivity={id:'stop',title:'Louvre',time:'10:30',category:'Sightseeing',estimate:null,place:{id:'attraction:wiki:100',name:'Louvre',latitude:48.8606,longitude:2.3376}};
const guidePhoto={url:'https://upload.wikimedia.org/wikipedia/commons/fixture.png',source:'https://commons.wikimedia.org/wiki/File:fixture.png',author:'Fixture photographer',license:'CC BY-SA 4.0'};
const row:GuidePlace={id:'wiki:100',name:'Louvre',latitude:48.8606,longitude:2.3376,guidePhoto};
const photo=(rows:GuidePlace[],item=stop)=>itineraryPhotoForStop(item,city,rows);
test('licensed same-place photos require exact identity/name and a close confirmed map point',()=>{
 assert.equal(photo([row])?.url,guidePhoto.url);
 assert.equal(photo([{...row,id:'way/200'}])?.url,guidePhoto.url);
 assert.equal(photo([{...row,name:'Louvre Museum Annex'}]),undefined);
 assert.equal(photo([{...row,latitude:43.2}]),undefined);
 assert.equal(photo([row],{...stop,place:undefined}),undefined);
 assert.equal(photo([row],{...stop,title:'[[Paris/Other place#Q243'}),undefined);
 assert.equal(photo([row],{...stop,category:'Food'}),undefined);
});
test('wrong hosts, missing license, missing photo and ambiguous matches are not used',()=>{
 assert.equal(photo([{...row,guidePhoto:undefined}]),undefined);
 assert.equal(photo([null as unknown as GuidePlace]),undefined);
 assert.equal(photo([{...row,guidePhoto:{...guidePhoto,license:'All rights reserved'}}]),undefined);
 assert.equal(photo([{...row,guidePhoto:{...guidePhoto,url:'https://evil.example/fixture.png'}}]),undefined);
 assert.equal(photo([{...row,guidePhoto:{...guidePhoto,source:'https://evil.example/fixture.png'}}]),undefined);
 const conflicting={...row,id:'way/201',guidePhoto:{...guidePhoto,url:'https://upload.wikimedia.org/wikipedia/commons/other.png'}};
 assert.equal(photo([{...row,id:'way/200'},conflicting]),undefined);
 assert.equal(photo([row,conflicting])?.url,guidePhoto.url,'exact same provider identity wins over nearby catalog duplicate');
});
