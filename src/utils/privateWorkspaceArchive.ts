import {privateWorkspaceKey,type WorkspaceStorage} from './deviceWorkspaceScope.ts';
import {itineraryKey} from './pipItinerary.mjs';
import {activeJourneyLimitMessage,assertActiveJourneyTransition,journeyStorageWithChanges} from './journeyCapacity.ts';
import {readDeviceBackup} from './deviceBackup.mjs';
import {parseStoredReviewDraft,pipDraftPrefix} from './pipDraftReview.ts';
import {decodeTripStays,parseTripStaysKey,tripStaysStorageKey} from './stayStorage.ts';

type Store=Pick<Storage,'length'|'key'|'getItem'|'setItem'|'removeItem'>;
export const privateArchiveKey='wander.workspace.private-archive.v1';
export const maxPrivateArchiveBytes=4_000_000;
const backgroundKey='wander.workspace-background.v1';
export const alternateDraftPrefix='wander.workspace.private-draft-version.v1.';
type Entry=[string,string];
export type PrivateWorkspaceArchive={schema:1;kind:'wanderwhiz-private-workspace';entries:Entry[]};
const isKey=(k:string)=>k!==backgroundKey&&privateWorkspaceKey(k)||Boolean(parseTripStaysKey(k));
const size=(s:string)=>new TextEncoder().encode(s).length;
const error=()=>Error('This recovery archive could not be checked. Nothing was changed.');
function archive(entries:Entry[]):PrivateWorkspaceArchive{
 const sorted=[...entries].sort(([a],[b])=>a.localeCompare(b));
 if(sorted.length>1200||new Set(sorted.map(([k])=>k)).size!==sorted.length||sorted.some(([k,v])=>!isKey(k)||k.length>1600||typeof v!=='string'))throw error();
 const result:PrivateWorkspaceArchive={schema:1,kind:'wanderwhiz-private-workspace',entries:sorted};
 if(size(JSON.stringify(result))>maxPrivateArchiveBytes)throw Error('These local records exceed the recovery file limit. Nothing was changed.');
 return result;
}
export function encodePrivateArchive(value:PrivateWorkspaceArchive){return JSON.stringify(archive(value.entries));}
export function parsePrivateArchive(raw:string):PrivateWorkspaceArchive{
 if(size(raw)>maxPrivateArchiveBytes)throw error();
 let parsed:unknown;try{parsed=JSON.parse(raw);}catch{throw error();}
 if(!parsed||typeof parsed!=='object'||!('schema' in parsed)||parsed.schema!==1||!('kind' in parsed)||parsed.kind!=='wanderwhiz-private-workspace'||!('entries' in parsed)||!Array.isArray(parsed.entries))throw error();
 if(!parsed.entries.every(row=>Array.isArray(row)&&row.length===2&&row.every(v=>typeof v==='string')))throw error();
 return archive(parsed.entries as Entry[]);
}
/** Raw guest/legacy rows are unowned. Only guest stays, never another UID. */
export function reviewGuestArchive(raw:Store):PrivateWorkspaceArchive{
 const entries:Entry[]=[];
 for(let i=0;i<raw.length;i++){
  const key=raw.key(i);if(!key||!isKey(key))continue;
  const stay=parseTripStaysKey(key);if(stay&&stay.ownerId!==null)continue;
  const value=raw.getItem(key);if(value!==null)entries.push([key,value]);
 }
 return archive(entries);
}
/** Exact scoped values, including malformed data, orphan owner lodgings,
 * previously archived guest originals and (optionally) in-memory drafts.
 * No auth tokens, browser settings or synchronization authorization.
 */
export function accountRecoveryArchive(store:WorkspaceStorage,memoryDrafts:Entry[]=[]){
 store.assertCurrent();if(!store.ownerId&&!store.temporary)throw Error('Sign in or open the separate temporary workspace before preparing recovery.');
 const entries:Entry[]=[];
 for(let i=0;i<store.length;i++){const key=store.key(i);if(!key||!isKey(key))continue;const value=store.getItem(key);if(value!==null)entries.push([key,value]);}
 // The prior synchronized snapshot is recovery evidence too, but restoring it
 // must never re-enable authorization. Preserve it under an inert key.
 const baseline=store.getItem(backgroundKey);if(baseline!==null){let n=1;while(entries.some(([k])=>k==='wander.workspace.private-recovery-meta.v1.sync-baseline.'+n))n++;entries.push(['wander.workspace.private-recovery-meta.v1.sync-baseline.'+n,baseline]);}
 // A newer in-memory draft is the active version, but keep any previous
 // raw draft separately in the nested originals archive rather than losing it.
 for(const [key,value] of memoryDrafts){
  if(!key.startsWith('wander.pip.review-draft.v1.'))throw error();
  const previous=entries.find(([k])=>k===key);
  if(previous&&previous[1]!==value){
   const id=key.slice('wander.pip.review-draft.v1.'.length);if(!/^[a-zA-Z0-9-]{1,80}$/.test(id))throw error();
   let n=1;while(entries.some(([k])=>k===alternateDraftPrefix+id+'.'+n))n++;
   entries.push([alternateDraftPrefix+id+'.'+n,previous[1]]);previous[1]=value;
  }else if(!previous)entries.push([key,value]);
 }
 return encodePrivateArchive(archive(entries));
}
export function prepareReviewedGuestArchive(raw:Store,owner:WorkspaceStorage,review:PrivateWorkspaceArchive,confirmed:boolean){
 if(!confirmed||!owner.ownerId)throw error();owner.assertCurrent();
 const encoded=encodePrivateArchive(review);
 if(encodePrivateArchive(reviewGuestArchive(raw))!==encoded)throw Error('Guest records changed. Review again before moving them.');
 const prior=owner.getItem(privateArchiveKey);
 if(prior!==null&&prior!==encoded)throw Error('This account already holds different archived originals. Download and review them first; no archive was replaced.');
 // Persist the exact original bytes FIRST. The raw guest entries may be removed
 // only after the secured copy can be read back.
 owner.setItem(privateArchiveKey,encoded);
 if(owner.getItem(privateArchiveKey)!==encoded)throw Error('The archive did not persist. Guest records were not removed.');
}
export function moveReviewedGuestOriginals(raw:Store,owner:WorkspaceStorage,review:PrivateWorkspaceArchive,confirmed:boolean){
 prepareReviewedGuestArchive(raw,owner,review,confirmed);
 const removed:Entry[]=[];
 try{
  for(const [key,value] of review.entries){
   owner.assertCurrent();if(raw.getItem(key)!==value)throw Error('Guest data changed.');
   raw.removeItem(key);removed.push([key,value]);
  }
 }catch{
  // Never overwrite a changed value; even if restoration fails the exact
  // archive remains under the explicitly confirmed account.
  for(const [key,value] of removed)try{if(raw.getItem(key)===null)raw.setItem(key,value);}catch{}
  throw Error('The move could not finish. A private archive retains the original records; review the remaining guest records before retrying.');
 }
}
function targetEntries(archive:PrivateWorkspaceArchive,ownerId:string|null){
 const result:Entry[]=archive.entries.map(([key,value])=>{
  const stay=parseTripStaysKey(key);
  return [stay?tripStaysStorageKey(stay.tripId,ownerId)!:key,value];
 });
 return new Map(result);
}
export function reviewPrivateArchiveRestore(store:WorkspaceStorage,source:string){
 store.assertCurrent();const parsed=parsePrivateArchive(source),target=targetEntries(parsed,store.ownerId);
 if(target.size!==parsed.entries.length)throw Error('The file contains multiple versions of the same accommodation. Nothing was changed.');
 let unreadable=false;
 try{
  const keys=[...target.keys()];readDeviceBackup({length:keys.length,key:i=>keys[i]??null,getItem:k=>target.get(k)??null},store.ownerId);
  for(const [key,value] of target){const stay=parseTripStaysKey(key);if(stay&&!decodeTripStays(value,stay.tripId).ok||key.startsWith(pipDraftPrefix)&&!parseStoredReviewDraft(key.slice(pipDraftPrefix.length),value))throw error();}
 }catch{unreadable=true;}
 const snapshot:Entry[]=[],conflicts:string[]=[];
 for(const [key,value] of target){const old=store.getItem(key);if(old!==null){snapshot.push([key,old]);if(old!==value)conflicts.push(key);}}
 // Never silently attach an older orphan accommodation to a different trip
 // merely because the same ID appears in the incoming or current workspace.
 try{
  const incomingIds=new Set<string>(JSON.parse(target.get(itineraryKey)??'[]').map((row:{id:string})=>row.id));
  const existingIds=new Set<string>(JSON.parse(store.getItem(itineraryKey)??'[]').map((row:{id:string})=>row.id));
  for(const id of incomingIds){const key=tripStaysStorageKey(id,store.ownerId);if(key&&!target.has(key)&&store.getItem(key)!==null&&!existingIds.has(id))conflicts.push(key);}
  for(const key of target.keys()){const stay=parseTripStaysKey(key);if(stay&&existingIds.has(stay.tripId)&&!incomingIds.has(stay.tripId))conflicts.push(key);}
 }catch{unreadable=true;}
 let capacityError='';
 if(!unreadable&&!conflicts.length)try{assertActiveJourneyTransition(store,journeyStorageWithChanges(store,target));}
 catch{capacityError=activeJourneyLimitMessage()+' Keep your recovery file until there is room.';}
 return {snapshot:JSON.stringify([store.ownerId,snapshot]),conflicts,unreadable,capacityError,count:target.size};
}
/** Import only absent/equal slots, never replace current records. Files with
 * conflicts stay available externally; review them as separate device copies.
 * A raw archive is recovery evidence, not permission to cloud-sync or parse
 * an invalid legacy record as a valid itinerary.
 */
export function restorePrivateArchive(store:WorkspaceStorage,source:string,reviewed:string,confirmed:boolean){
 if(!confirmed)throw error();store.assertCurrent();
 const latest=reviewPrivateArchiveRestore(store,source);
 if(latest.capacityError)throw Error(latest.capacityError);
 if(latest.snapshot!==reviewed||latest.conflicts.length||latest.unreadable)throw Error('The destination has changed or contains conflicting records. Nothing was overwritten.');
 const target=targetEntries(parsePrivateArchive(source),store.ownerId),written:string[]=[];
 try{for(const [key,value] of target){store.assertCurrent();if(store.getItem(key)===value)continue;if(store.getItem(key)!==null)throw error();store.setItem(key,value);written.push(key);}}
 catch{for(const key of written)try{if(store.getItem(key)===target.get(key))store.removeItem(key);}catch{}throw Error('Could not finish restoring. The original recovery file is unchanged; review the records before retrying.');}
}

/** Earlier raw drafts remain explicitly exportable, never automatically selected. */
export function earlierDraftRecoveryFiles(store:WorkspaceStorage){store.assertCurrent();const files:{key:string;source:string}[]=[];for(let i=0;i<store.length;i++){const key=store.key(i),match=key?.startsWith(alternateDraftPrefix)?/^([a-zA-Z0-9-]{1,80})\.(\d+)$/.exec(key.slice(alternateDraftPrefix.length)):null;if(!key||!match)continue;const raw=store.getItem(key);if(raw!==null)files.push({key,source:encodePrivateArchive(archive([['wander.pip.review-draft.v1.'+match[1],raw]]))});}return files;}

export function keepRecoveryFileAsArchive(store:WorkspaceStorage,source:string,confirmed:boolean){
 if(!confirmed)throw error();store.assertWritable();parsePrivateArchive(source);
 const current=store.getItem(privateArchiveKey);if(current!==null&&current!==source)throw Error('A different private archive already exists. Export and keep both files; nothing was replaced.');
 store.setItem(privateArchiveKey,source);if(store.getItem(privateArchiveKey)!==source)throw error();
}
