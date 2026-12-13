import React,{useEffect,useState} from 'react';
import {FiDownload} from 'react-icons/fi';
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
 return <section className="ww-usage-panel" aria-labelledby="ww-usage-controls">
  <div className="ww-usage-head">
   <div>
    <h2 id="ww-usage-controls">Usage counts</h2>
    <p id="ww-usage-help">Off by default. Only totals are kept in this browser. This setting doesn’t record trip details or messages, and nothing is sent.</p>
   </div>
   <label className="ww-usage-toggle"><input type="checkbox" aria-label="Keep anonymous action counts on this device" aria-describedby="ww-usage-help" checked={enabled} onChange={e=>change(e.target.checked)}/> <span>Keep counts</span></label>
  </div>
  {enabled&&<>
   <dl className="ww-usage-counts" aria-label="Counts on this device">{usageActions.map(action=><div key={action}><dt>{usageLabel(action)}</dt><dd>{counts[action]??0}</dd></div>)}</dl>
   <div className="ww-usage-footer">
    <p>Turning this off clears the counts. They aren’t included in backups.</p>
    <button type="button" onClick={exportCounts}><FiDownload aria-hidden="true"/> Download counts</button>
   </div>
  </>}
  <p role="status" className="ww-usage-notice">{notice}</p>
 </section>;
}
