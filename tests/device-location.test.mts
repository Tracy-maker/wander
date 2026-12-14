import assert from 'node:assert/strict';
import test from 'node:test';
import {requestDeviceLocation} from '../src/utils/deviceLocation.mjs';
const options={maximumAge:60000,timeout:6500,enableHighAccuracy:false};
const position:GeolocationPosition={
 coords:{latitude:43.65,longitude:-79.38,accuracy:10,altitude:null,altitudeAccuracy:null,heading:null,speed:null,toJSON(){return {};}},
 timestamp:1,toJSON(){return {};},
};
const locationError=(code:1|3):GeolocationPositionError=>({code,message:'Synthetic test error',PERMISSION_DENIED:1,POSITION_UNAVAILABLE:2,TIMEOUT:3});
test('a transient location timeout retries once, using the real position if provided',()=>{
 const attempts:PositionOptions[]=[],seen:number[]=[];
 requestDeviceLocation({getCurrentPosition(ok,fail,opts){
  assert.ok(opts);
  attempts.push(opts);
  attempts.length===1?fail?.(locationError(3)):ok(position);
 }},options,pos=>seen.push(pos.coords.longitude),error=>seen.push(error.code));
 assert.deepEqual(seen,[-79.38]);
 assert.equal(attempts.length,2);
 assert.ok((attempts[1].maximumAge??0)>=options.maximumAge);
});
test('refused permission is never retried, and a superseded request cannot update the page',()=>{
 let requests=0;
 const result:(number|string)[]=[], delayed:{callback?:PositionCallback}={};
 const record=(value:number|string)=>result.push(value);
 requestDeviceLocation({getCurrentPosition(_ok,fail){requests++;fail?.(locationError(1));}},options,()=>record('success'),e=>record(e.code));
 assert.deepEqual(result,[1]);assert.equal(requests,1);
 let active=true;
 requestDeviceLocation({getCurrentPosition(ok){delayed.callback=ok;}},options,()=>record('late'),()=>record('error'),()=>active);
 active=false;assert.ok(delayed.callback);delayed.callback(position);
 assert.deepEqual(result,[1]);
});
