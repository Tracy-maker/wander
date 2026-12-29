// Browser-only data boundary: private keys are physically partitioned by UID.
// Never replace window.localStorage itself. Captured handles are revoked on
// every identity transition, including A -> B -> A, to reject late writes.
const namespacePrefix='wander.private-workspace.v1.';
const accountPrefix=(uid:string)=>namespacePrefix+encodeURIComponent(uid).replace(/\./g,'%2E')+'.';
const temporaryPrefix='wander.temporary-workspace.v1.';
const validTemporaryId=(id:unknown):id is string=>typeof id==='string'&&/^[a-zA-Z0-9-]{1,80}$/.test(id);
export const temporaryModePreference='wander.temporary-mode.v1';
const erasurePrefix='wander.workspace-erasure-pending.v1.';
const erasureKey=(uid:string)=>erasurePrefix+encodeURIComponent(uid);
export const isAccountErasureMarker=(key:string)=>key.startsWith(erasurePrefix);
const exact=new Set(['wanderwhiz.trip.v1','wander.pip.itineraries.v1','wanderwhiz.pip.v2','wander.tracker-currency-by-day.v1','wander.fx-reminder.days','wanderwhiz.event.destination.v1','wander.workspace-background.v1','wander.workspace.private-archive.v1','wander.trip.starter-draft.v1']);
const privatePrefixes=['wander.trip.lifecycle.v1.','wander.pip.review-draft.v1.','wander.trip.explore-day.v1.','wander.trip.map-city.v1.','wanderwhiz.trip-weather-viewed.v1:','wander.workspace.private-draft-version.v1.','wander.workspace.private-recovery-meta.v1.'];
export const privateWorkspaceKey=(key:string)=>exact.has(key)||privatePrefixes.some(prefix=>key.startsWith(prefix));
// A key may need identity isolation without being travel data for erasure.
// Pip's persisted panel/launcher coordinates and size are UI preferences only.
export const travelWorkspaceDataKey=(key:string)=>key!=='wanderwhiz.pip.v2'&&privateWorkspaceKey(key);
export const scopedWorkspaceKey=(key:string)=>key.startsWith(namespacePrefix)||key.startsWith(temporaryPrefix);
export const scopedTravelRecord=(key:string)=>{if(key.startsWith(temporaryPrefix)){const tail=key.slice(temporaryPrefix.length),end=tail.indexOf('.'),logical=tail.slice(end+1);return end>0&&validTemporaryId(tail.slice(0,end))&&(travelWorkspaceDataKey(logical)||stayOwner(logical)===null);}if(!scopedWorkspaceKey(key))return false;const tail=key.slice(namespacePrefix.length),end=tail.indexOf('.');return end>0&&travelWorkspaceDataKey(tail.slice(end+1));};
const stayPrefix='wander.trip.stays.v1.';
function stayOwner(key:string):string|null|undefined{
 if(!key.startsWith(stayPrefix))return undefined;
 const m=/^wander\.trip\.stays\.v1\.(guest|user:([^:]+)):(.+)$/.exec(key);
 if(!m)return undefined;try{return m[2]?decodeURIComponent(m[2]):null;}catch{return undefined;}
}
export type WorkspaceStorage=Storage&{readonly ownerId:string|null;readonly epoch:number;readonly temporary:boolean;readonly temporaryId:string|null;assertCurrent():void;assertWritable():void;eventKey(key:string|null):string|null|undefined};
let owner:string|null|undefined=null,epoch=0,temporary=false,temporaryId:string|null=null,liveOwner:()=>string|null|undefined=()=>null;
export function beginWorkspaceIdentity(resolve:()=>string|null|undefined){owner=undefined;temporary=false;temporaryId=null;epoch++;liveOwner=resolve;}
export function activateWorkspaceIdentity(next:string|null){if(owner!==next||temporary){owner=next;temporary=false;temporaryId=null;epoch++;}return epoch;}
export function activateTemporaryWorkspace(id:string){if(!validTemporaryId(id))throw Error('Temporary workspace could not be opened.');owner=null;temporary=true;temporaryId=id;epoch++;return epoch;}
export function invalidateWorkspaceIdentity(){owner=undefined;temporary=false;temporaryId=null;epoch++;}
export function workspaceIdentity(){return {ownerId:owner,epoch,temporary,temporaryId};}
export function captureWorkspaceStorage(source:Storage|(()=>Storage),freezeSource:Storage|(()=>Storage)=source):WorkspaceStorage{
 const raw=()=>typeof source==='function'?source():source;
 const capturedOwner=owner,capturedEpoch=epoch,capturedTemporary=temporary,capturedTemporaryId=temporaryId;
 const assertCurrent=()=>{if(capturedOwner===undefined||owner!==capturedOwner||capturedEpoch!==epoch||capturedTemporary!==temporary||capturedTemporaryId!==temporaryId||!capturedTemporary&&liveOwner()!==capturedOwner)throw Error('The account on this browser changed. Nothing was written to another workspace.');};
 const freeze=()=>typeof freezeSource==='function'?freezeSource():freezeSource;
 const assertWritable=()=>{assertCurrent();if(capturedOwner&&freeze().getItem(erasureKey(capturedOwner))!==null)throw Error('Account deletion is being reviewed. Local edits are paused until it finishes.');};
 const prefix=capturedTemporary?temporaryPrefix+capturedTemporaryId+'.':capturedOwner===null?'':accountPrefix(capturedOwner!);
 function logical(physical:string|null):string|null|undefined{
  if(physical===null)return null;
  if(physical.startsWith(erasurePrefix))return undefined;
  if(capturedTemporary){if(physical.startsWith(prefix)){const key=physical.slice(prefix.length);return privateWorkspaceKey(key)||stayOwner(key)===null?key:undefined;}if(scopedWorkspaceKey(physical)||privateWorkspaceKey(physical)||physical.startsWith(stayPrefix))return undefined;return physical;}
  if(scopedWorkspaceKey(physical))return prefix&&physical.startsWith(prefix)&&privateWorkspaceKey(physical.slice(prefix.length))?physical.slice(prefix.length):undefined;
  if(physical.startsWith(stayPrefix))return stayOwner(physical)===capturedOwner?physical:undefined;
  if(privateWorkspaceKey(physical))return capturedOwner===null?physical:undefined;
  return physical;
 }
 function physical(key:string){assertCurrent();if(scopedWorkspaceKey(key)||key.startsWith(erasurePrefix))throw Error('Cannot access another workspace.');if(key.startsWith(stayPrefix)&&stayOwner(key)!==capturedOwner)throw Error('Cannot access another account’s accommodation.');return privateWorkspaceKey(key)||capturedTemporary&&stayOwner(key)===null?prefix+key:key;}
 function change(key:string,value:string|null){
  assertWritable();const mapped=physical(key),before=raw().getItem(mapped);
  if(value===null)raw().removeItem(mapped);else raw().setItem(mapped,value);
  // A different tab may publish the deletion marker between the first check
  // and the synchronous storage write. Never report that edit as successful.
  try{assertWritable();}catch(error){
   try{if(raw().getItem(mapped)===value){if(before===null)raw().removeItem(mapped);else raw().setItem(mapped,before);}}catch{/* Raw recovery is still necessary on a storage failure. */}
   throw error;
  }
 }
 const keys=()=>{assertCurrent();return Array.from({length:raw().length},(_,i)=>logical(raw().key(i))).filter((k):k is string=>typeof k==='string');};
 return {ownerId:capturedOwner!,epoch:capturedEpoch,temporary:capturedTemporary,temporaryId:capturedTemporaryId,assertCurrent,assertWritable,eventKey(key){assertCurrent();return logical(key);},get length(){return keys().length;},key(i){return keys()[i]??null;},getItem(key){return raw().getItem(physical(key));},setItem(key,value){change(key,value);},removeItem(key){change(key,null);},clear(){throw Error('Use the explicit device-data clearing controls.');}};
}
export const workspaceLocalStorage=()=>captureWorkspaceStorage(()=>window.localStorage);
export const workspaceSessionStorage=()=>captureWorkspaceStorage(()=>window.sessionStorage,()=>window.localStorage);
export function workspaceStorageEventKey(event:StorageEvent){try{return workspaceLocalStorage().eventKey(event.key);}catch{return undefined;}}
// Guest records are deliberately never auto-assigned to the next account.
// Counts can be shown without opening the content; actual review is explicit.
export function legacyWorkspaceKeyCount(raw:Storage){
 let count=0;for(let i=0;i<raw.length;i++){
  const key=raw.key(i);if(!key)continue;
  if(key.startsWith('wander.pip.review-draft.v1.')||key.startsWith('wander.trip.lifecycle.v1.')||stayOwner(key)===null||key==='wander.workspace.private-archive.v1'){count++;continue;}
  if(key!=='wander.pip.itineraries.v1'&&key!=='wanderwhiz.trip.v1')continue;
  const value=raw.getItem(key);if(!value)continue;
  try{const record=JSON.parse(value);if(key==='wander.pip.itineraries.v1'){if(!Array.isArray(record)||record.length)count++;}
   else if(!record||typeof record!=='object'||record.saved?.length||record.expenses?.length||Object.keys(record.budgets??{}).length||Object.keys(record.days??{}).length)count++;
  }catch{count++;} // preserve malformed legacy data and explain in review
 }
 return count;
}

// Caller holds the existing cross-tab workspace Web Lock through the entire
// remote erasure operation. The identity-scoped marker rejects ordinary writes
// in this and other upgraded tabs, including fallback memory drafts. A crashed
// browser can recover its marker only after obtaining the same Web Lock.
export function accountErasureFrozen(raw:Pick<Storage,'getItem'>,uid:string){return raw.getItem(erasureKey(uid))!==null;}
export function beginAccountErasureFreeze(raw:Storage,scope:WorkspaceStorage,token:string){
 scope.assertWritable();if(!scope.ownerId||!token)throw Error('Sign in before deleting an account.');
 const key=erasureKey(scope.ownerId);if(raw.getItem(key)!==null)throw Error('An account deletion is already pending.');
 raw.setItem(key,token);if(raw.getItem(key)!==token)throw Error('Could not pause local editing.');
 return ()=>{if(raw.getItem(key)===token)raw.removeItem(key);};
}
export function recoverAccountErasureFreeze(raw:Storage,scope:WorkspaceStorage){scope.assertCurrent();if(!scope.ownerId)throw Error('Sign in before recovering a deletion review.');raw.removeItem(erasureKey(scope.ownerId));}

export function savedTemporaryWorkspaceIds(raw:Pick<Storage,'length'|'key'>){const ids=new Set<string>();for(let i=0;i<raw.length;i++){const key=raw.key(i);if(!key?.startsWith(temporaryPrefix))continue;const id=key.slice(temporaryPrefix.length).split('.')[0];if(validTemporaryId(id))ids.add(id);}return [...ids].sort();}
export function temporaryWorkspaceExists(raw:Pick<Storage,'length'|'key'>){return savedTemporaryWorkspaceIds(raw).length>0;}
export function chooseTemporaryMode(id:string=globalThis.crypto?.randomUUID?.()??Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')){if(!validTemporaryId(id))throw Error('Invalid temporary workspace.');try{window.sessionStorage.setItem(temporaryModePreference,id);}catch{}return id;}
export function leaveTemporaryMode(){try{window.sessionStorage.removeItem(temporaryModePreference);}catch{}window.location.reload();}
export function openSavedTemporaryMode(id:string){chooseTemporaryMode(id);window.location.reload();}
export function selectedTemporaryMode(){try{const id=typeof window!=='undefined'?window.sessionStorage.getItem(temporaryModePreference):null;return validTemporaryId(id)?id:null;}catch{return null;}}
export function temporaryModeChosen(){return selectedTemporaryMode()!==null;}

/** Stop the departing account's background authorization, never its saved
 * trips or backup data. A Firebase cross-tab transition may skip the before
 * hook, so this deliberately removes only the known prior UID's opt-in key
 * before advancing the scope epoch; it never reads the next account. */
export function revokeDepartingWorkspaceSync(source:Pick<Storage,'removeItem'>|(()=>Pick<Storage,'removeItem'>),nextOwner:string|null){
 if(temporary||!owner||owner===nextOwner)return;
 try{const raw=typeof source==='function'?source():source;raw.removeItem(accountPrefix(owner)+'wander.workspace-background.v1');}catch{/* Sign-out must not be blocked by unavailable browser storage. */}
}
