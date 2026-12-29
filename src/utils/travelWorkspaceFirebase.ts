import {collection,doc,getDocFromCache,getDocFromServer,getDocsFromServer,getFirestore,limit,onSnapshot,query,runTransaction,serverTimestamp,Timestamp} from 'firebase/firestore';
import app,{auth} from '../firebase';
import {assertWorkspaceJourneyCapacity,backupFromWorkspace,equalRows,MAX_WORKSPACE_ROWS,readWorkspaceRows,WORKSPACE_SCHEMA} from './travelWorkspace';
import type {WorkspaceRow} from './travelWorkspace';
import type {WorkspaceVersion} from './workspaceSyncPolicy';

export const accommodationWorkspaceEnabled=process.env.REACT_APP_TRIP_STAY_SYNC_ENABLED==='true';
export type CloudWorkspace={revision:number;rows:WorkspaceRow[];updatedAt:Timestamp|null;stayRevision?:number};
type WorkspaceHead={revision:number;count:number;updatedAt:Timestamp|null};
const changed=()=>Object.assign(Error('Your cloud workspace changed on another device. Review it again before saving.'),{code:'aborted'});
const inconsistent=()=>Error('The cloud workspace is incomplete or uses an unsupported format. Your device is unchanged.');
const allowed=(uid:string)=>{
 if(!app||auth?.currentUser?.uid!==uid||!auth.currentUser.emailVerified)throw Error('Sign in with your verified travel account before opening its cloud data.');
 return getFirestore(app);
};
const rootFor=(uid:string)=>doc(allowed(uid),'wanderTravelWorkspace',uid);
const stayFor=(uid:string)=>doc(rootFor(uid),'accommodation','v1');
// Versioned additive extension is never returned by the legacy records query.
const stayRows=(data:unknown,root:WorkspaceHead)=>{
 if(!data)return {revision:0,rows:[] as WorkspaceRow[]};
 const d=data as {schema?:number;revision?:number;payload?:unknown;updatedAt?:unknown};
 if(d.schema!==1||!Number.isSafeInteger(d.revision)||d.revision!<1||d.revision!>root.revision||
  typeof d.payload!=='string'||new TextEncoder().encode(d.payload).length>700_000||!(d.updatedAt instanceof Timestamp))throw inconsistent();
 let rows:WorkspaceRow[];
 try{rows=readWorkspaceRows(JSON.parse(d.payload));}catch{throw inconsistent();}
 if(rows.some(r=>r.kind!=='stay'))throw inconsistent();
 return {revision:d.revision!,rows};
};
function head(data:unknown):WorkspaceHead{
 if(data===undefined)return {revision:0,count:0,updatedAt:null};
 const d=data as {schema?:number;revision?:number;recordCount?:number;updatedAt?:unknown};
 if(!d||d.schema!==WORKSPACE_SCHEMA||!Number.isSafeInteger(d.revision)||Number(d.revision)<1||!Number.isInteger(d.recordCount)||Number(d.recordCount)<0||Number(d.recordCount)>MAX_WORKSPACE_ROWS||!(d.updatedAt instanceof Timestamp))throw inconsistent();
 return {revision:Number(d.revision),count:Number(d.recordCount),updatedAt:d.updatedAt};
}
function sameHead(a:WorkspaceHead,b:WorkspaceHead){
 return a.revision===b.revision&&a.count===b.count&&(a.updatedAt===null?b.updatedAt===null:b.updatedAt!==null&&a.updatedAt.isEqual(b.updatedAt));
}
export const workspaceHeadStamp=(timestamp:Timestamp|null)=>timestamp===null?'absent':timestamp.seconds+':'+timestamp.nanoseconds;
export function watchWorkspaceRevision(uid:string,onRevision:(version:WorkspaceVersion)=>void,onError:(error?:unknown)=>void){
 return onSnapshot(rootFor(uid),{includeMetadataChanges:true},snap=>{
  if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
  try{const current=head(snap.data());onRevision({revision:current.revision,headStamp:workspaceHeadStamp(current.updatedAt)});}catch(error){onError(error);}
 },onError);
}
export async function loadWorkspace(uid:string):Promise<CloudWorkspace>{
 const root=rootFor(uid),first=head((await getDocFromServer(root)).data());
 const docs=await getDocsFromServer(query(collection(root,'records'),limit(MAX_WORKSPACE_ROWS+1)));
 const stayDoc=accommodationWorkspaceEnabled?await getDocFromServer(stayFor(uid)):null;
 const last=head((await getDocFromServer(root)).data());allowed(uid);
 if(!sameHead(first,last))throw changed();
 if(docs.size!==last.count)throw inconsistent();
 const rows=readWorkspaceRows(docs.docs.map(snap=>{
  const value=snap.data();
  if(value.schema!==WORKSPACE_SCHEMA||value.id!==snap.id||!Number.isSafeInteger(value.revision)||value.revision<1||value.revision>last.revision)throw inconsistent();
  return value;
 }));
 if(rows.some(r=>r.kind==='stay'))throw inconsistent();
 const stays=stayDoc?stayRows(stayDoc.data(),last):null;
 const combined=readWorkspaceRows([...rows,...(stays?.rows??[])]);
 backupFromWorkspace(combined);
 return {revision:last.revision,updatedAt:last.updatedAt,rows:combined,...(stays?{stayRevision:stays.revision}:{})};
}
export async function writeWorkspace(uid:string,previous:CloudWorkspace,next:WorkspaceRow[]){
 const root=rootFor(uid),db=allowed(uid);
 const incoming=readWorkspaceRows(next),outgoing=readWorkspaceRows(previous.rows);
 assertWorkspaceJourneyCapacity(outgoing,incoming);
 const oldStays=outgoing.filter(r=>r.kind==='stay'),newStays=incoming.filter(r=>r.kind==='stay');
 if(!accommodationWorkspaceEnabled&&(oldStays.length||newStays.length))throw inconsistent();
 if(accommodationWorkspaceEnabled&&previous.stayRevision===undefined)throw inconsistent();
 const oldRecords=outgoing.filter(r=>r.kind!=='stay'),newRecords=incoming.filter(r=>r.kind!=='stay');
 const old=new Map(oldRecords.map(row=>[row.id,row]));
 const current=new Map(newRecords.map(row=>[row.id,row]));
 const remove=oldRecords.filter(r=>!current.has(r.id)),write=newRecords.filter(r=>!equalRows(r,old.get(r.id)));
 const stayChange=JSON.stringify(oldStays)!==JSON.stringify(newStays)||Boolean(previous.stayRevision&&remove.some(r=>r.kind==='trip'));
 const stayPayload=JSON.stringify(newStays);
 if(new TextEncoder().encode(stayPayload).length>700_000)throw Error('These changes are too large to save together. Your data is unchanged.');
 if(remove.length+write.length>450)throw Error('These changes are too large to save together. Your data is unchanged.');
 const committed:WorkspaceVersion=await runTransaction(db,async tx=>{
  const snapshot=head((await tx.get(root)).data());
  const staySnapshot=accommodationWorkspaceEnabled?stayRows((await tx.get(stayFor(uid))).data(),snapshot):null;
  allowed(uid);
  if(!sameHead(snapshot,{revision:previous.revision,count:oldRecords.length,updatedAt:previous.updatedAt})||
   staySnapshot&&staySnapshot.revision!==previous.stayRevision)throw changed();
  // A no-op against Firestore can still replace local records. Validate the
  // reviewed head under the transaction before allowing that device write.
  if(!remove.length&&!write.length&&!stayChange)return {revision:snapshot.revision,headStamp:workspaceHeadStamp(snapshot.updatedAt)};
  const revision=snapshot.revision+1;
  for(const row of remove)tx.delete(doc(collection(root,'records'),row.id));
  for(const row of write)tx.set(doc(collection(root,'records'),row.id),{...row,schema:WORKSPACE_SCHEMA,revision});
  if(stayChange){
   if(newStays.length)tx.set(stayFor(uid),{schema:1,revision,payload:stayPayload,updatedAt:serverTimestamp()});
   else if(previous.stayRevision)tx.delete(stayFor(uid));
  }
  tx.set(root,{schema:WORKSPACE_SCHEMA,revision,recordCount:newRecords.length,updatedAt:serverTimestamp()});
  return {revision};
 });
 // Acknowledged SDK cache resolves the server timestamp without a network
 // request. If missing/stale, leave the stamp unknown and do a bounded review
 // instead of claiming a same-number revision is still the same workspace.
 if(committed.headStamp===undefined)try{
  allowed(uid);
  const snap=await getDocFromCache(root),cached=head(snap.data());
  if(!snap.metadata.hasPendingWrites&&cached.revision===committed.revision&&cached.count===newRecords.length){
   return {...committed,headStamp:workspaceHeadStamp(cached.updatedAt)};
  }
 }catch{/* Existing account and conflict checks still apply. */}
 return committed;
}

export async function eraseAccountCloudData(uid:string){
 const previous=await loadWorkspace(uid);
 const root=rootFor(uid),db=allowed(uid);
 const oldTrips=doc(db,'wanderTripSync',uid),oldBackup=doc(db,'wanderDeviceBackup',uid);
 await runTransaction(db,async tx=>{
  const snapshot=await tx.get(root),current=head(snapshot.data());
  const stays=accommodationWorkspaceEnabled?await tx.get(stayFor(uid)):null;
  allowed(uid);
  const records=previous.rows.filter(r=>r.kind!=='stay');
  if(!sameHead(current,{revision:previous.revision,count:records.length,updatedAt:previous.updatedAt})||
   stays&&stayRows(stays.data(),current).revision!==previous.stayRevision)throw changed();
  for(const row of records)tx.delete(doc(collection(root,'records'),row.id));
  if(stays?.exists())tx.delete(stayFor(uid));
  if(snapshot.exists())tx.delete(root);
  tx.delete(oldTrips);tx.delete(oldBackup);
 });
}
