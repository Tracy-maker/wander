// One browser workspace holds one set of local device data. Keep the signed-in
// owner's UID alongside the baseline, never enable it across account switches.
export const backgroundPreferenceKey='wander.workspace-background.v1';
export type WorkspaceVersion={revision:number;headStamp?:string};
export type BackgroundPreference=WorkspaceVersion&{uid:string;rows:unknown[]};
const validHeadStamp=(value:unknown):value is string=>typeof value==='string'&&/^(?:absent|-?\d{1,15}:\d{1,9})$/.test(value);
export function sameWorkspaceVersion(a:WorkspaceVersion,b:WorkspaceVersion){return a.revision===b.revision&&validHeadStamp(a.headStamp)&&a.headStamp===b.headStamp;}
export function workspaceVersionReset(known:WorkspaceVersion,observed:WorkspaceVersion){
 return observed.revision<known.revision||observed.revision===known.revision&&validHeadStamp(known.headStamp)&&validHeadStamp(observed.headStamp)&&observed.headStamp!==known.headStamp;
}
type Store=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
export function readBackgroundPreference(storage:Store):BackgroundPreference|null{
 try{
  const record=JSON.parse(storage.getItem(backgroundPreferenceKey)??'null');
  return record&&typeof record.uid==='string'&&record.uid.length>0&&
   Number.isSafeInteger(record.revision)&&record.revision>=0&&Array.isArray(record.rows)?
   {uid:record.uid,revision:record.revision,rows:record.rows,...(validHeadStamp(record.headStamp)?{headStamp:record.headStamp}:{})}:null;
 }catch{return null;}
}
export const forgetBackgroundPreference=(storage:Store)=>{try{storage.removeItem(backgroundPreferenceKey);}catch{/* No automatic write when storage is unavailable. */}};
export function setBackgroundPreference(storage:Store,value:BackgroundPreference){
 storage.setItem(backgroundPreferenceKey,JSON.stringify(value));
}
export function backgroundDelay(failures:number){return Math.min(15*60_000,30_000*2**Math.max(0,failures-1));}
export function backgroundFailure(error:unknown){
 const code=typeof error==='object'&&error&&'code' in error&&typeof error.code==='string'?error.code.replace(/^firestore\//,''):null;
 if(code==='resource-exhausted')return 'quota';
 return code==='unavailable'||code==='deadline-exceeded'||code==='aborted'?'retry':'pause';
}
export const workspaceManualRestore='wander-workspace-manual-restore';
const lockName='wander-device-workspace';
export async function withWorkspaceLock<T>(task:()=>Promise<T>,automatic=false):Promise<T|undefined>{
 const locks=typeof navigator!=='undefined'?navigator.locks:undefined;
 if(!locks)return automatic?undefined:task();
 return locks.request(lockName,{ifAvailable:true},async lock=>{
  if(lock)return task();
  if(!automatic)throw Error('Another tab is syncing this device. Try again in a moment.');
 });
}
// A cap per browser installation across accounts; the Firebase project quota
// is shared and still authoritative. Count failed or raced reads as attempts.
export function reserveBackgroundPass(storage:Store,now=Date.now()){
 const key='wander.workspace-background-window.v1',date=new Date(now).toISOString().slice(0,10);
 const saved=storage.getItem(key);
 const previous=saved?JSON.parse(saved):null;
 const count=previous?.date===date?previous.count:0;
 if(!Number.isSafeInteger(count)||count<0||count>=24)return false;
 storage.setItem(key,JSON.stringify({date,count:count+1}));
 return true;
}
