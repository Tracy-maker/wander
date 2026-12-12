import React,{useEffect,useState} from 'react';
import {localUsageEvent,readUsage,setLocalUsage,usageActions,usageEnabled,usageLabel} from '../../utils/localUsage';

export default function LocalUsagePreferences(){
 const [enabled,setEnabled]=useState(()=>usageEnabled(localStorage)),[counts,setCounts]=useState(()=>readUsage(localStorage)),[notice,setNotice]=useState('');
 useEffect(()=>{
  const update=()=>{setEnabled(usageEnabled(localStorage));setCounts(readUsage(localStorage));};
  window.addEventListener(localUsageEvent,update);window.addEventListener('storage',update);
  return()=>{window.removeEventListener(localUsageEvent,update);window.removeEventListener('storage',update);};
 },[]);
 function change(value:boolean){
  if(!setLocalUsage(localStorage,value)){setNotice('Could not update this setting. Check that browser storage is available.');return;}
  setNotice(value?'Local counts are on. Nothing is sent.':'Local counts were deleted and will no longer be recorded.');
 }
 function exportCounts(){
  const file=new Blob([JSON.stringify({schema:1,counts:readUsage(localStorage)},null,2)],{type:'application/json'});
  const url=URL.createObjectURL(file);
  const link=document.createElement('a');link.href=url;link.download='wanderwhiz-action-counts.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);setNotice('Counts downloaded. They will only leave this device if you share the file.');
 }
 return <section className="ww-panel" aria-labelledby="ww-usage-controls">
  <h2 id="ww-usage-controls">Optional usage counts</h2>
  <p>Off by default. If you turn this on, this browser counts a few actions, such as plans saved. It doesn’t keep names, trip details, locations or chat text. Nothing is sent to WanderWhiz or anyone else.</p>
  <label><input type="checkbox" checked={enabled} onChange={e=>change(e.target.checked)}/> Keep anonymous action counts on this device</label>
  {enabled&&<><dl>{usageActions.map(action=><div key={action}><dt>{usageLabel(action)}</dt><dd>{counts[action]??0}</dd></div>)}</dl>
   <button type="button" className="ww-secondary" onClick={exportCounts}>Download counts</button>
   <p className="ww-small">Turning this off clears the counts on this device. They are not part of your cloud backups.</p></>}
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
