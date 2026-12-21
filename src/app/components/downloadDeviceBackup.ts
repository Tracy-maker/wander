import {encodeDeviceBackup,readDeviceBackup} from '../../utils/deviceBackup.mjs';

export function downloadDeviceBackup(ownerId:string|null=null,includeStays=true){
 const raw=encodeDeviceBackup(readDeviceBackup(window.localStorage,ownerId,includeStays));
 const url=URL.createObjectURL(new Blob([raw],{type:'application/json'}));
 const link=document.createElement('a');
 link.href=url;link.download='wanderwhiz-device-copy.json';
 document.body.append(link);
 try{link.click();}finally{link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return raw;
}
