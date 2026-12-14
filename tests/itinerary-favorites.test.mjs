import test from 'node:test';
import assert from 'node:assert/strict';
import {saveConfirmedStopFavorites} from '../src/utils/itineraryFavorites.ts';
import {saveItinerary,validateItinerary} from '../src/utils/pipItinerary.mjs';
import {emptyTrip} from '../src/utils/tripPlan.mjs';
const place={id:'verified',name:'Sensō-ji Temple',latitude:35.7148,longitude:139.7967};
const parts=[{title:'Morning temple',time:'09:00',category:'Temple',estimate:null,place},{title:'Free time',time:'19:30–21:00',category:'Activity',estimate:null}];
const draft={destination:'Tokyo, Japan',currency:'JPY',budget:9000,days:[{items:parts}]};
test('only verified stops create favorites, existing rows are not toggled off',()=>{
 const base=emptyTrip(),once=saveConfirmedStopFavorites(base,parts,'Tokyo, Japan');
 assert.deepEqual(once.saved.map(x=>x.id),['verified']);
 assert.equal(saveConfirmedStopFavorites(once,parts,'Tokyo, Japan'),once);
 assert.deepEqual(saveConfirmedStopFavorites(base,validateItinerary(draft).days[0].items,'Tokyo, Japan').saved,[]);
});
test('untrusted default cannot store model coordinates; accepted UI places may be saved explicitly',()=>{
 const store={getItem:()=>null,setItem:()=>{}};
 assert.equal(saveItinerary(store,draft).days[0].items[0].place,undefined);
 assert.equal(saveItinerary(store,draft,{allowConfirmedPlaces:true}).days[0].items[0].place.id,'verified');
});
