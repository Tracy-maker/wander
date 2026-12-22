// Only for browser regression. Never run during a production deployment.
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
const manifest=JSON.parse(await readFile(new URL('../docs/FIREBASE_PUBLIC_ASSETS_SHA256.json',import.meta.url),'utf8'));
const root=process.env.WW_ARTWORK_FIXTURE_ROOT;
const allowNetwork=process.env.WW_ARTWORK_FIXTURE_SOURCE==='firebase';
const output=path.resolve('.artwork-test-fixtures');
const items=[
 '/guide/user-guide/trip.webp',
 '/guide/home-photo/adapt.webp',
 '/guide/home-photo/discover.webp',
 '/guide/home-photo/journey.webp',
 '/guide/home-photo/plan.webp',
 '/guide/user-guide/weather.webp',
 '/guide/user-guide/explore.webp',
 '/guide/user-guide/agenda.webp',
 '/guide/user-guide/currency.webp',
 '/guide/user-guide/rain.webp',
 '/guide/user-guide/sleep.webp',
 '/guide/user-guide/walk.webp',
 '/guide/user-guide/spend.webp',
 '/guide/user-guide/time.webp',
 '/guide/user-guide/skip.webp',
 '/guide/my-trip-companions.webp',
];
function checksum(bytes){return createHash('sha256').update(bytes).digest('hex')}
function verify(bytes,expected,name){if(bytes.length!==expected.bytes||checksum(bytes)!==expected.sha256)throw Error('Artwork fixture hash mismatch: '+name);return bytes;}
async function prepare(local){
 const remote=local==='/guide/user-guide/trip.webp'?'/v1/guide/user-guide/trip-8cf375fa.webp':'/v1'+local;
 const expected=manifest[remote];if(!expected)throw Error('Missing pinned artwork: '+remote);
 const dest=path.join(output,local.slice(1));await mkdir(path.dirname(dest),{recursive:true});
 try{verify(await readFile(dest),expected,local);return;}catch{}
 let bytes;
 if(root){
  bytes=verify(await readFile(path.join(root,'public',local.slice(1))),expected,local);
 }else if(allowNetwork){
  let failure;
  for(let attempt=0;attempt<2;attempt++){
   try{
    const response=await fetch('https://wanderwhiz-assets.web.app'+remote,{redirect:'error',signal:AbortSignal.timeout(20000)});
    if(!response.ok)throw Error('Static Firebase artwork returned '+response.status);
    const chunks=[];let length=0;
    for await(const chunk of response.body){length+=chunk.length;if(length>expected.bytes)throw Error('Unexpected asset size');chunks.push(chunk);}
    bytes=verify(Buffer.concat(chunks),expected,local);break;
   }catch(error){failure=error}
  }
  if(!bytes)throw failure;
 }else throw Error('Set WW_ARTWORK_FIXTURE_ROOT to the approved local mirror or explicitly WW_ARTWORK_FIXTURE_SOURCE=firebase for a one-time hashed download.');
 await writeFile(dest,bytes);
}
for(let start=0;start<items.length;start+=3)await Promise.all(items.slice(start,start+3).map(prepare));
console.log('Verified '+items.length+' exact artwork fixtures outside the runtime/build.');
