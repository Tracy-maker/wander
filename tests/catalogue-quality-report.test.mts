import assert from 'node:assert/strict';
import {test} from 'node:test';
import {summarizeCatalogueQuality} from '../scripts/catalogue-quality-report.mts';

const base={kind:'place',source:'OpenStreetMap',name:'PRIVATE_MARKER Park',city:'Melbourne',countryCode:'AU',latitude:-37.81,longitude:144.96,observedAt:'2026-12-12T11:00:00Z'};
test('reports exact comparable duplicates by kind without outputting names or coordinates',()=>{
 const sample=summarizeCatalogueQuality([base,{...base,source:'Wikidata',name:'  private_marker  PARK  '},{...base,city:'Sydney'}, {...base,latitude:91}, {...base,longitude:null,email:'PRIVATE_MARKER'}],'2026-12-13');
 assert.equal(sample.totals.records,5);
 assert.equal(sample.totals.complete,3);
 assert.equal(sample.totals.duplicateRows,1);
 assert.equal(sample.totals.duplicateAssessable,3);
 assert.equal(sample.totals.duplicateRatio,1/3);
 assert.equal(sample.totals.invalidCoordinates,2);
 assert.deepEqual(sample.bySource,{OpenStreetMap:4,Wikidata:1});
 assert.doesNotMatch(JSON.stringify(sample),/PRIVATE_MARKER|144\.96|Sydney|Melbourne/);
});
test('checks event end dates in the chosen city date without counting today as expired',()=>{
 const event={...base,kind:'event',source:'Ticketmaster',startDate:'2026-12-01'};
 const sample=summarizeCatalogueQuality([{...event,endDate:'2026-12-12'},{...event,endDate:'2026-12-13'},{...event,endDate:'2026-11-31'},{...event,endDate:'2026-11-30'},null],'2026-12-13');
 assert.equal(sample.byKind.event.expired,1);
 assert.equal(sample.byKind.event.missingOrInvalidEndDate,2);
 assert.equal(sample.byKind.event.complete,2);
 assert.equal(sample.ignored,1);
});
test('keeps unknown denominators null and checks dates and provenance',()=>{
 const empty=summarizeCatalogueQuality([],'2026-12-13');
 assert.equal(empty.totals.completeness,null);
 assert.equal(empty.totals.duplicateRatio,null);
 const sample=summarizeCatalogueQuality([{...base,city:'',countryCode:'abc',observedAt:'2026-11-31T11:00:00Z',source:'PRIVATE_MARKER'}],'2026-12-13');
 assert.equal(sample.totals.complete,0);
 assert.equal(sample.totals.missingLocation,1);
 assert.equal(sample.totals.missingOrInvalidTimestamp,1);
 assert.equal(sample.totals.duplicateRatio,null);
 assert.deepEqual(sample.bySource,{});
 assert.throws(()=>summarizeCatalogueQuality([],'2026-02-29'),/valid city-local/);
});
test('keeps recurring events on different local dates separate',()=>{
 const event={...base,kind:'event',source:'Headliner'};
 const sample=summarizeCatalogueQuality([{...event,startDate:'2026-12-12',endDate:'2026-12-12'},{...event,startDate:'2026-12-13',endDate:'2026-12-13'}],'2026-12-12');
 assert.equal(sample.byKind.event.duplicateRows,0);
});
