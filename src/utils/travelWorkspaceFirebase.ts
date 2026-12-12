import {collection,doc,getDocFromServer,getDocsFromServer,getFirestore,limit,onSnapshot,query,runTransaction,serverTimestamp} from 'firebase/firestore';
import app,{auth} from '../firebase';
import {backupFromWorkspace,equalRows,MAX_WORKSPACE_ROWS,readWorkspaceRows,WORKSPACE_SCHEMA} from './travelWorkspace';
import type {WorkspaceRow} from './travelWorkspace';

export type CloudWorkspace={revision:number;rows:WorkspaceRow[]};
const changed=()=>Error('Your cloud workspace changed on another device. Review it again before saving.');
const inconsistent=()=>Error('The cloud workspace is incomplete or uses an unsupported format. Your device is unchanged.');
const allowed=(uid:string)=>{
 if(!app||auth?.currentUser?.uid!==uid||!auth.currentUser.emailVerified)throw Error('Sign in with your verified travel account before opening its cloud data.');
 return getFirestore(app);
};
const rootFor=(uid:string)=>doc(allowed(uid),'wanderTravelWorkspace',uid);
function head(data:unknown):{revision:number;count:number}{
 if(data===undefined)return {revision:0,count:0};
 const d=data as {schema?:number;revision?:number;recordCount?:number};
 if(!d||d.schema!==WORKSPACE_SCHEMA||!Number.isSafeInteger(d.revision)||Number(d.revision)<1||!Number.isInteger(d.recordCount)||Number(d.recordCount)<0||Number(d.recordCount)>MAX_WORKSPACE_ROWS)throw inconsistent();
 return {revision:Number(d.revision),count:Number(d.recordCount)};
}
export function watchWorkspaceRevision(uid:string,onRevision:(revision:number)=>void,onError:()=>void){
 return onSnapshot(rootFor(uid),{includeMetadataChanges:true},snap=>{
  if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
  try{onRevision(head(snap.data()).revision);}catch{onError();}
 },onError);
}
export async function loadWorkspace(uid:string):Promise<CloudWorkspace>{
 const root=rootFor(uid),first=head((await getDocFromServer(root)).data());
 const docs=await getDocsFromServer(query(collection(root,'records'),limit(MAX_WORKSPACE_ROWS+1)));
 const last=head((await getDocFromServer(root)).data());allowed(uid);
 if(first.revision!==last.revision)throw changed();
 if(docs.size!==last.count)throw inconsistent();
 const rows=readWorkspaceRows(docs.docs.map(snap=>{
  const value=snap.data();
  if(value.schema!==WORKSPACE_SCHEMA||value.id!==snap.id||!Number.isSafeInteger(value.revision)||value.revision<1||value.revision>last.revision)throw inconsistent();
  return value;
 }));
 backupFromWorkspace(rows);
 return {revision:last.revision,rows};
}
export async function writeWorkspace(uid:string,previous:CloudWorkspace,next:WorkspaceRow[]){
 const root=rootFor(uid),db=allowed(uid);
 const incoming=readWorkspaceRows(next),outgoing=readWorkspaceRows(previous.rows);
 backupFromWorkspace(incoming);
 const old=new Map(outgoing.map(row=>[row.id,row]));
 const current=new Map(incoming.map(row=>[row.id,row]));
 const remove=outgoing.filter(r=>!current.has(r.id)),write=incoming.filter(r=>!equalRows(r,old.get(r.id)));
 if(remove.length+write.length>450)throw Error('These changes are too large to save together. Your data is unchanged.');
 if(!remove.length&&!write.length)return previous.revision;
 return runTransaction(db,async tx=>{
  const snapshot=head((await tx.get(root)).data());
  allowed(uid);
  if(snapshot.revision!==previous.revision||snapshot.count!==outgoing.length)throw changed();
  const revision=snapshot.revision+1;
  for(const row of remove)tx.delete(doc(collection(root,'records'),row.id));
  for(const row of write)tx.set(doc(collection(root,'records'),row.id),{...row,schema:WORKSPACE_SCHEMA,revision});
  tx.set(root,{schema:WORKSPACE_SCHEMA,revision,recordCount:incoming.length,updatedAt:serverTimestamp()});
  return revision;
 });
}

export async function eraseAccountCloudData(uid:string){
 const previous=await loadWorkspace(uid);
 const root=rootFor(uid),db=allowed(uid);
 const oldTrips=doc(db,'wanderTripSync',uid),oldBackup=doc(db,'wanderDeviceBackup',uid);
 await runTransaction(db,async tx=>{
  const snapshot=await tx.get(root),current=head(snapshot.data());allowed(uid);
  if(current.revision!==previous.revision||current.count!==previous.rows.length)throw changed();
  for(const row of previous.rows)tx.delete(doc(collection(root,'records'),row.id));
  if(snapshot.exists())tx.delete(root);
  tx.delete(oldTrips);tx.delete(oldBackup);
 });
}
