import ScrollablePanel from './ScrollablePanel';
import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {listPipDrafts,pipDraftsChanged,pipDraftUrl} from '../../utils/pipDraftReview';

export default function PipDraftList(){
 const [drafts,setDrafts]=useState(listPipDrafts);
 useEffect(()=>{
  const refresh=()=>setDrafts(listPipDrafts());
  window.addEventListener(pipDraftsChanged,refresh);window.addEventListener('storage',refresh);
  return()=>{window.removeEventListener(pipDraftsChanged,refresh);window.removeEventListener('storage',refresh);};
 },[]);
 if(!drafts.length)return null;
 return <section className="ww-panel ww-trip-panel ww-pip-draft-list" aria-label="Trip drafts">
  <h2>Trip drafts</h2>
  <p className="ww-small">Drafts are not saved trips. Open a draft to review and confirm it.</p>
  <ScrollablePanel label="Saved draft list" initialItems={4} mobileOnly><ul>{drafts.map(({id,plan,persistent})=><li key={id} data-scroll-item><Link to={pipDraftUrl(id)}>Continue {plan.destination} draft</Link> · {plan.startDate} · {plan.days.length} {plan.days.length===1?'day':'days'}{!persistent?' · This tab only':''}</li>)}</ul></ScrollablePanel>
 </section>;
}
