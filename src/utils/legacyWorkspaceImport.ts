import {encodeDeviceBackup,readDeviceBackup,restoreDeviceBackup,type DeviceBackup} from './deviceBackup.mjs';
import {workspaceFromBackup} from './travelWorkspace.ts';
import {itineraryKey} from './pipItinerary.mjs';
import {decodeTripStays,parseTripStaysKey,tripStaysStorageKey} from './stayStorage.ts';
import type {WorkspaceStorage} from './deviceWorkspaceScope.ts';
import {pipDraftPrefix,parseStoredReviewDraft} from './pipDraftReview.ts';

type Raw=Pick<Storage,'length'|'key'|'getItem'>;
export type LegacyReview={snapshot:string;backup:DeviceBackup;drafts:[string,string][];rows:number;retainedOwnerStays:number};
export function reviewLegacyWorkspace(raw:Raw,account:WorkspaceStorage):LegacyReview{
 account.assertCurrent();const uid=account.ownerId;if(!uid)throw Error('Sign in first.');
 const existing=readDeviceBackup(account,uid);
 // This first-import workflow intentionally never replaces an existing account
 // workspace. The ordinary reviewed backup merge remains available separately.
 if(workspaceFromBackup(existing).length)throw Error('This account already has local travel records. Use your existing reviewed backup import instead.');
 const guest=readDeviceBackup(raw,null),snapshot=encodeDeviceBackup(guest),rows=workspaceFromBackup(guest).length;
 const backup:DeviceBackup={schema:1,entries:{...guest.entries}},drafts:[string,string][]= [];
 const plans=JSON.parse(backup.entries[itineraryKey]??'[]') as {id:string}[];
 let retainedOwnerStays=0;
 // Match prior account-owned accommodation to a reviewed, exact legacy plan ID.
 // Never overwrite existing owner accommodation with the guest version.
 for(const plan of plans){
  const ownedKey=tripStaysStorageKey(plan.id,uid)!,owned=account.getItem(ownedKey);
  if(owned===null)continue;
  if(!decodeTripStays(owned,plan.id).ok)throw Error('Existing account accommodation could not be checked. Nothing was changed.');
  delete backup.entries[tripStaysStorageKey(plan.id,null)!];retainedOwnerStays++;
 }
 for(let i=0;i<raw.length;i++){
  const key=raw.key(i);if(!key?.startsWith(pipDraftPrefix))continue;
  const value=raw.getItem(key);if(value===null)continue;
  const draft=parseStoredReviewDraft(key.slice(pipDraftPrefix.length),value);
  if(!draft)throw Error('A legacy draft could not be checked. The original remains on this device.');
  if(account.getItem(key)!==null)throw Error('An existing draft has the same ID. Nothing was copied.');
  drafts.push([key,JSON.stringify(draft)]);
 }
 drafts.sort((a,b)=>a[0].localeCompare(b[0]));
 const signature=JSON.stringify([snapshot,encodeDeviceBackup(backup),drafts,retainedOwnerStays,existing]);
 return {snapshot:signature,backup,drafts,rows,retainedOwnerStays};
}
export function copyReviewedLegacyWorkspace(raw:Raw,account:WorkspaceStorage,review:LegacyReview,confirmed:boolean){
 if(!confirmed)throw Error('Confirm ownership before importing.');account.assertCurrent();
 const latest=reviewLegacyWorkspace(raw,account);if(latest.snapshot!==review.snapshot)throw Error('Device records changed. Review them again before copying.');
 // Take a raw rollback snapshot of destination keys only. Guest originals are
 // never changed. Writes occur synchronously under the captured identity.
 const keys=new Set<string>(Object.keys(latest.backup.entries).map(key=>{const stay=parseTripStaysKey(key);return stay?tripStaysStorageKey(stay.tripId,account.ownerId)!:key;}));
 for(const [key] of latest.drafts)keys.add(key);
 const old=new Map([...keys].map(key=>[key,account.getItem(key)]));
 try{
  restoreDeviceBackup(account,latest.backup,account.ownerId);
  for(const [key,value] of latest.drafts)account.setItem(key,value);
 }catch(error){
  // Keep source intact even if device storage fails during rollback.
  try{for(const [key,value] of old){if(value===null)account.removeItem(key);else account.setItem(key,value);}}catch{/* Explicit recovery remains available from original guest data. */}
  if(error instanceof Error&&error.message.startsWith('You can keep up to 3 active trips'))throw error;
  throw Error('Could not complete the import. The original guest records are unchanged. Review again before retrying.');
 }
}
