import {test} from 'node:test';
import assert from 'node:assert/strict';
import {backgroundDelay,backgroundFailure,backgroundPreferenceKey,forgetBackgroundPreference,readBackgroundPreference,reserveBackgroundPass,setBackgroundPreference,withWorkspaceLock} from '../src/utils/workspaceSyncPolicy.ts';
function store(){
 const cache=new Map<string,string>();
 return {getItem:(key:string)=>cache.get(key)??null,setItem:(key:string,value:string)=>{cache.set(key,value);},removeItem:(key:string)=>{cache.delete(key);}};
}
test('workspace background preference stores only one explicit owner and a revision, and rejects damaged data',()=>{
 const storage=store();
 assert.equal(readBackgroundPreference(storage),null);
 setBackgroundPreference(storage,{uid:'a',revision:4,rows:[]});
 assert.deepEqual(readBackgroundPreference(storage),{uid:'a',revision:4,rows:[]});
 forgetBackgroundPreference(storage);
 assert.equal(readBackgroundPreference(storage),null);
 storage.setItem(backgroundPreferenceKey,JSON.stringify({uid:'a',revision:-1,rows:[]}));
 assert.equal(readBackgroundPreference(storage),null);
});
test('workspace pass budget is bounded per browser and UTC day; quota and permissions are not retryable',()=>{
 const storage=store(),start=Date.UTC(2026,11,18);
 for(let i=0;i<24;i++)assert.equal(reserveBackgroundPass(storage,start),true);
 assert.equal(reserveBackgroundPass(storage,start+23*3_600_000),false);
 assert.equal(reserveBackgroundPass(storage,start+24*3_600_000),true);
 assert.equal(backgroundFailure({code:'resource-exhausted'}),'quota');
 assert.equal(backgroundFailure({code:'permission-denied'}),'pause');
 assert.equal(backgroundFailure({code:'unavailable'}),'retry');
 assert.equal(backgroundDelay(1),30_000);
 assert.equal(backgroundDelay(100),900_000);
});


test('automatic and manual actions share one browser lock; an occupied lock yields no write',async()=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 const names:string[]=[];
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{
  request:async(name:string,_opts:unknown,use:(lock:null)=>Promise<unknown>)=>{names.push(name);return use(null);},
 }}});
 try{
  const forbidden=async()=>assert.fail('attempted to write while another tab holds the lock');
  assert.equal(await withWorkspaceLock(forbidden,true),undefined);
  await assert.rejects(withWorkspaceLock(forbidden),/Another tab/);
  assert.deepEqual(names,['wander-device-workspace','wander-device-workspace']);
 }finally{
  if(original)Object.defineProperty(globalThis,'navigator',original);else Reflect.deleteProperty(globalThis,'navigator');
 }
});
