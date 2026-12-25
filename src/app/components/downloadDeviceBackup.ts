import {workspaceLocalStorage} from '../../utils/deviceWorkspaceScope';
import {encodeDeviceBackup,readDeviceBackup} from '../../utils/deviceBackup.mjs';

export function downloadDeviceBackup(ownerId:string|null=null,includeStays=true){
 const localStorage=workspaceLocalStorage();localStorage.assertCurrent();
 if(localStorage.ownerId!==ownerId)throw Error('The account changed before the download.');
 const raw=encodeDeviceBackup(readDeviceBackup(localStorage,ownerId,includeStays));
 const url=URL.createObjectURL(new Blob([raw],{type:'application/json'}));
 const link=document.createElement('a');
 link.href=url;link.download='wanderwhiz-device-copy.json';
 document.body.append(link);
 try{link.click();}finally{link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return raw;
}
