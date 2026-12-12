import test from 'node:test';
import assert from 'node:assert/strict';
import {pipPlaceIntent,wantsNearby,isNearbyDiscovery,publicExploreLink,publicExploreDestination,getPipLocalPosition} from '../src/utils/pipDestination.mjs';
test('explicit Explore and weather requests do not assume a local city',()=>{
 assert.deepEqual(pipPlaceIntent('Explore Tokyo, Japan'),{kind:'explore',query:'Tokyo, Japan'});
 assert.deepEqual(pipPlaceIntent('What is the weather in Paris?'),{kind:'weather',query:'Paris'});
 assert.deepEqual(pipPlaceIntent('我想探索首尔'),{kind:'explore',query:'首尔'});
 assert.deepEqual(pipPlaceIntent("I'm currently in Singapore"),{kind:'here',query:'Singapore'});
 assert.deepEqual(pipPlaceIntent('我现在在大连'),{kind:'here',query:'大连'});
 assert.deepEqual(pipPlaceIntent('Find events in Tokyo'),{kind:'events',query:'Tokyo'});
 assert.equal(pipPlaceIntent('Explore a destination'),null);
 assert.equal(pipPlaceIntent('Explore nearby'),null);
 assert.equal(wantsNearby('Find a supermarket near me'),true);
 assert.equal(isNearbyDiscovery('Find a supermarket near me'),true);
 assert.equal(wantsNearby('Find a hotel for my trip to Mumbai'),false);
});
test('Explore accepts explicit city links but local coordinates are never written into links',()=>{
 const place={label:'Tokyo, Japan',lat:35.6812,lng:139.7671};
 const url=new URL(publicExploreLink(place),'https://example.com');
 assert.deepEqual(publicExploreDestination(url.searchParams),place);
 assert.equal(publicExploreLink({...place,label:'Current location'},'food'),'/attractions?view=food');
 assert.equal(publicExploreDestination(new URLSearchParams({lat:'95',lng:'32',destination:'test'})),null);
 assert.equal(publicExploreDestination(new URLSearchParams({destination:'test'})),null);
});
test('Pip only accepts coordinates from a granted position',async()=>{
 assert.deepEqual(await getPipLocalPosition({getCurrentPosition:ok=>ok({coords:{latitude:1.3,longitude:103.8}})}),{lat:1.3,lng:103.8,label:'Current location'});
 assert.equal(await getPipLocalPosition({getCurrentPosition:(_ok,err)=>err({code:1})}),null);
 assert.equal(await getPipLocalPosition(undefined),null);
});

test('forecast time words are not treated as part of the city',()=>{
 assert.deepEqual(pipPlaceIntent('Weather in Tokyo tomorrow'),{kind:'weather',query:'Tokyo'});
 assert.deepEqual(pipPlaceIntent('What is the weather in Tokyo on 2026-12-20?'),{kind:'weather',query:'Tokyo'});
 assert.deepEqual(pipPlaceIntent('东京明天天气怎么样？'),{kind:'weather',query:'东京'});
 assert.equal(pipPlaceIntent('What is the weather in my area tonight?'),null);
});
