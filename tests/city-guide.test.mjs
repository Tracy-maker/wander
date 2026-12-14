import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cityGuide,normalizeNearbyTowns,normalizeWikiAttractions} from '../server/cityGuide.mjs';
import {EVENT_CITIES,nearbyCities,mergeNearbyCities,countryCodeForName,searchEventCities} from '../src/utils/eventCities.mjs';
const mel=EVENT_CITIES.find(c=>c.name==='Melbourne');
test('nearby dropdown includes Geelong, Ballarat and Bendigo without duplicate towns',()=>{const cities=nearbyCities(mel);for(const name of ['Geelong','Ballarat','Bendigo'])assert.ok(cities.some(c=>c.name===name));const merged=mergeNearbyCities(mel,[...cities,{name:'Gisborne',lat:-37.49,lng:144.59,zone:'Australia/Melbourne'},{name:'Too far',lat:0,lng:0,zone:'UTC'}]);assert.ok(merged.some(c=>c.name==='Gisborne'));assert.equal(merged.filter(c=>c.name==='Geelong').length,1);assert.ok(!merged.some(c=>c.name==='Too far'));});
test('country search lists Chinese and Japanese cities and accepts Chinese country names',async()=>{assert.equal(countryCodeForName('中国'),'CN');assert.ok((await searchEventCities('China')).some(c=>c.name==='Dalian'));assert.ok((await searchEventCities('Japan')).some(c=>c.name==='Tokyo'));let n=0;const cities=await searchEventCities('Iran',undefined,async url=>{if(++n===1){assert.match(url,/alpha\/IR/);return Response.json({capital:['Tehran']});}assert.match(url,/countryCode=IR/);return Response.json({results:[{name:'Tehran',country:'Iran',country_code:'IR',latitude:35.6892,longitude:51.389,timezone:'Asia/Tehran'}]});});assert.equal(cities[0].country,'IR');});
test('town and landmark normalization rejects far away or invalid records',()=>{const towns=normalizeNearbyTowns({elements:[{lat:-38.1499,lon:144.3617,tags:{place:'city',name:'Geelong'}},{lat:0,lon:0,tags:{place:'town',name:'Far'}},{lat:-37.8,lon:144.96,tags:{place:'town',name:'Too close'}}]},mel,mel.zone);assert.deepEqual(towns.map(c=>c.name),['Geelong']);const rows=normalizeWikiAttractions({query:{pages:{1:{ns:0,pageid:1,title:'Museum',coordinates:[{lat:mel.lat,lon:mel.lng}],pageprops:{wikibase_item:'Q123'},fullurl:'https://en.wikipedia.org/wiki/Museum'},2:{ns:0,pageid:2,title:'Museum out of range',coordinates:[{lat:0,lon:0}]} } }},mel);assert.equal(rows.length,1);assert.equal(rows[0].wikidata,'Q123');});
test('city guide uses live provider results without fabricating places',async()=>{let called=0;const result=await cityGuide({mode:'attractions',lat:12.1,lng:33.1},{fetchImpl:async(url)=>{if(++called===1){assert.match(url,/wikipedia/);return Response.json({query:{pages:{1:{ns:0,pageid:1,title:'City Museum',coordinates:[{lat:12.1,lon:33.1}],pageprops:{wikibase_item:'Q1'}}}}});}return Response.json({elements:[]});},enrich:async rows=>rows});assert.equal(result.places[0].name,'City Museum');await assert.rejects(cityGuide({mode:'attractions',lat:'bad',lng:0}),e=>e.status===400);});

test('city-guide attractions retain the provenance of the coordinates and catalogue row',async()=>{
 const point={lat:41.9028,lng:12.4964};
 const {parseVoyageListings}=await import('../server/voyageAttractions.mjs');
 const {normalizePublicCatalogue}=await import('../scripts/collect-catalogue-quality.mts');
 const wiki=normalizeWikiAttractions({query:{pages:{1:{ns:0,pageid:1,title:'City Museum',coordinates:[{lat:point.lat,lon:point.lng}]}}}},point);
 const voyage=parseVoyageListings('{{see|name=City Gallery|lat=41.903|long=12.4965}}',point,'Rome');
 assert.equal(wiki[0].source,'Wikipedia');
 assert.equal(voyage[0].source,'Wikivoyage');
 const sample=normalizePublicCatalogue({places:[wiki[0],voyage[0],{name:'No source supplied'}]},'place',{city:'Rome',countryCode:'IT'});
 assert.deepEqual(sample.recordsForAudit.map(row=>row.source),['Wikipedia','Wikivoyage',undefined]);
});
