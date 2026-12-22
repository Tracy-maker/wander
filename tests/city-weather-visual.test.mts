import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cityWeatherVisual,nasaCityView} from '../src/utils/cityWeatherVisual.ts';
test('archival photos match named city, geographic bounds and daylight',()=>{
 const dalian={lat:38.914,lng:121.614};
 assert.equal(cityWeatherVisual(dalian,'大连','day')?.path,'cities/dalian-day.webp');
 assert.equal(cityWeatherVisual(dalian,'Dalian, China','night')?.path,'cities/dalian-night.webp');
 assert.equal(cityWeatherVisual({lat:35.67,lng:139.65},'Dalian','day'),null);
 assert.equal(cityWeatherVisual(dalian,'Other city','day'),null);
 assert.equal(cityWeatherVisual({lat:-37.81,lng:144.96},'Melbourne','day'),null);
 assert.equal(cityWeatherVisual(null,'Dalian','day'),null);
 const link=new URL(nasaCityView(dalian)!);
 assert.equal(link.hostname,'worldview.earthdata.nasa.gov');
 assert.deepEqual(link.searchParams.get('v')?.split(',').map(Number),[120.11,37.91,123.11,39.91]);
});
