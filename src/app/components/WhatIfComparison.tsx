// Read-only presentation of checked What If alternatives. No itinerary writes or provider requests.
import {useMemo,useState} from 'react';
import {FiLock} from 'react-icons/fi';
import {ActionButton} from '../design/ActionButton';
import ScrollablePanel from './ScrollablePanel';
import ItineraryMapCanvas from './ItineraryMapCanvas';
import GeoapifyAttribution from './GeoapifyAttribution';
import {coordinate} from '../../utils/mapData.mjs';
import type {EditableActivity} from '../../utils/pipItinerary.mjs';
import type {ReadyReview} from '../../utils/whatIfReview';
import type {WalkLessResult,WalkMetric} from '../../utils/walkLessSimulation';
import {hotelClock,stayRouteRows,type StaySimulation} from '../../utils/whatIfStayEvidence';
import {rainReplacementSources} from '../../utils/whatIfRainPlaces';
import {isUnpinnedMealSlot,mealDetourNote} from '../../utils/whatIfMealWindows';
import {amountLabel,clockLabel,km,min,usesGeoapify,savedEstimateLabel,durationLabel} from '../../utils/whatIfPresentation';
import {decisionComparison,decisionChanges,decisionGoalStatus,decisionBenefit,reviewBudget,type DecisionGoal,type DecisionRow,type ScenarioKind,type TimingDraftEvidence} from '../../utils/whatIfDecisionMetrics';
import {dayTimeSlot} from '../../utils/tripClockTime';
import {itineraryDisplayTitle} from '../../utils/itineraryDisplayTitle';
const titleOf=(item:{title:string})=>itineraryDisplayTitle(item.title).title;
type WalkReview=Extract<WalkLessResult,{status:'ready'}>;

type MetricRow=DecisionRow;
function scenarioMetrics(review:ReadyReview,kind:ScenarioKind,currency:string,savedOriginal:readonly EditableActivity[],draftTiming?:TimingDraftEvidence){
 const routeLabel=review.remainingOnly?'Remaining walk':review.accommodation?'Walk with hotel endpoints':'Walk between stops';
 return decisionComparison({original:savedOriginal,suggested:review.suggested,before:review.before,after:review.after,currency,kind,budget:kind==='spend'?reviewBudget(review):undefined,routeLabel,draftTiming}).rows;
}
export function MetricTable({rows,label='Plan comparison'}:{rows:MetricRow[];label?:string}){
 if(!rows.length)return null;
 return <table className="ww-what-if-metric-table" aria-label={label}>
  <thead><tr><th scope="col">Metric</th><th scope="col"><h4>Original</h4></th><th scope="col"><h4>Suggested</h4></th></tr></thead>
  <tbody>{rows.map(row=><tr key={row.label}><th scope="row">{row.label}</th><td><span data-comparison-value>{row.before}</span></td><td><span data-comparison-value>{row.after}</span>{row.delta&&row.delta!=='No change'&&<small className="ww-small" style={{display:'block',fontWeight:400}}>{row.delta}</small>}</td></tr>)}</tbody>
 </table>;
}
export function ScenarioMetrics({review,kind,currency,savedOriginal=review.original,draftTiming}:{review:ReadyReview;kind:ScenarioKind;currency:string;savedOriginal?:readonly EditableActivity[];draftTiming?:TimingDraftEvidence}){
 const rows=scenarioMetrics(review,kind,currency,savedOriginal,draftTiming);
 if(review.remainingOnly&&review.remainingStarts)rows.splice(1,0,{label:'Next remaining visit',before:review.remainingStarts.before===undefined?'Not set':clockLabel(review.remainingStarts.before),after:review.remainingStarts.after===undefined?'Not set':clockLabel(review.remainingStarts.after)});
 const accommodation=review.accommodation;
 const hotel=(value:number|undefined)=>value===undefined?'Not verified':hotelClock(value);
 if(accommodation?.start)rows.splice(2,0,{label:'Hotel departure (estimated)',before:hotel(accommodation.beforeDeparture),after:hotel(accommodation.afterDeparture)});
 if(accommodation?.return)rows.splice(3,0,{label:'Hotel return (estimated)',before:hotel(accommodation.beforeReturn),after:hotel(accommodation.afterReturn)});
 return <><MetricTable rows={rows}/><p className="ww-small">Original times are saved local times. Known durations include only stops with a start and end. Suggested timings are drafts until applied; missing or estimated timings do not imply a verified saving. Walking time is a network estimate, not elapsed time. Unallocated time is not confirmed rest. {review.block&&!review.after&&'Route unverified: proposed time ranges cover scheduled stops only, not verified travel.'}</p></>;
}
export function ScenarioGoal({review,goal,savedOriginal,draftTimes,requestedStart}:{review:ReadyReview;goal:DecisionGoal|null;savedOriginal:readonly EditableActivity[];draftTimes?:boolean;requestedStart?:number}){
 return <p className="ww-small" aria-label="Goal outcome"><strong>{decisionGoalStatus(review,goal,savedOriginal,draftTimes,requestedStart)}</strong></p>;
}
export function ScenarioBenefit({review,kind,currency,savedOriginal,goal,draftTimes}:{review:ReadyReview;kind:ScenarioKind;currency:string;savedOriginal:readonly EditableActivity[];goal:DecisionGoal|null;draftTimes:boolean}){
 const benefit=decisionBenefit(review,kind,currency,savedOriginal,goal,draftTimes);
 return <div aria-label="Main comparison benefit"><p className="ww-walk-gain"><strong>{benefit.headline}</strong></p><p className="ww-small">{benefit.note}</p></div>;
}
export function ScenarioChanges({review,kind,savedOriginal=review.original,priorities,protectionReasons,goal,currency,draftTiming}:{review:ReadyReview;kind:ScenarioKind;savedOriginal?:readonly EditableActivity[];priorities?:Readonly<Record<string,string>>;protectionReasons?:Readonly<Record<string,string>>;goal?:DecisionGoal|null;currency?:string;draftTiming?:TimingDraftEvidence}){
 const changes=decisionChanges(savedOriginal,review.suggested,kind,{review,priorities,protectionReasons,goal,currency,draftTiming});
 const costs=(review.proposal as typeof review.proposal & {costEvidence?:readonly {stopId:string;title:string;amount:number;currency:string;source:string;removed:boolean}[]}).costEvidence;
 return <>
  <section aria-label="What changed" className="ww-what-if-stage">
   {changes.added.map(({stop,reason})=><p key={stop.id}><strong>Replacement:</strong> {titleOf(stop)}. {reason}</p>)}
   {changes.changed.map(({stop,reason})=><p key={stop.id}><strong>Adjusted:</strong> {titleOf(stop)}. {reason}</p>)}
   {changes.removed.map(({stop,reason})=><p key={stop.id}><strong>Left out:</strong> {titleOf(stop)}. {reason}</p>)}
   {!!changes.kept.length&&<p className="ww-small"><strong>Kept:</strong> {changes.kept.map(item=>titleOf(item)+(priorities?.[item.id]?' ('+priorities[item.id]+')':'')).join(', ')}.</p>}
   {changes.keptReasons.map(({stop,reason})=><p className="ww-small" key={stop.id}>{titleOf(stop)}: {reason}</p>)}
   {kind==='rain'&&rainReplacementSources(review.proposal).map(({title,url})=><p key={url}><a href={url} target="_blank" rel="noreferrer">{title}</a></p>)}
   <ul className="ww-small">{(review.proposal.details??[]).filter((_,i)=>kind!=='rain'||i!==0).map(line=><li key={line}>{line}</li>)}</ul>
  </section>

  {costs?.length?<ul className="ww-small">{costs.map(cost=><li key={cost.stopId}>{titleOf(cost)}: {amountLabel(cost.amount,cost.currency)} · {cost.source==='traveller-checked'?'traveller checked':'saved unpaid estimate'} · {cost.removed?'set aside':'kept'}</li>)}</ul>:null}
 </>;
}
export function ScenarioComparison({review,city,kind,currency,savedOriginal=review.original,draftTiming}:{review:ReadyReview;city:string;kind:ScenarioKind;currency:string;savedOriginal?:readonly EditableActivity[];draftTiming?:TimingDraftEvidence}){
 const [map,setMap]=useState<'Original'|'Suggested'>('Suggested'),[showMap,setShowMap]=useState(false);
 const groups=[{name:'Original' as const,items:savedOriginal,metric:review.before},{name:'Suggested' as const,items:review.suggested,metric:review.after}];
 const spend=kind==='spend'?reviewBudget(review):undefined;
 const mapped=groups[map==='Suggested'?1:0];
 const mappedCoverage=map==='Suggested'?review.partialRoute?.after:review.partialRoute?.before;
 const mappedPaths=mapped.metric?.paths?.length?mapped.metric.paths:mappedCoverage?.paths;
 return <>
  {review.partialRoute&&<p className="ww-small">Partial route only: {review.partialRoute.before.verified}/{review.partialRoute.before.legs} original and {review.partialRoute.after.verified}/{review.partialRoute.after.legs} suggested connections verified. These are not whole-day walking totals. {review.partialRoute.before.verified>0&&<>Original checked legs: {km(review.partialRoute.before.metres)} · {min(review.partialRoute.before.seconds)}. </>}{review.partialRoute.after.verified>0&&<>Suggested checked legs: {km(review.partialRoute.after.metres)} · {min(review.partialRoute.after.seconds)}.</>}</p>}
  {review.accommodation&&<p className="ww-small">{[review.accommodation.start,review.accommodation.return].filter(Boolean).join(' · ')}. Accommodation locations are unchanged. Times are walking estimates{review.accommodation.checkinAt!==undefined?' · Check-in from '+hotelClock(review.accommodation.checkinAt):''}.</p>}
  {(usesGeoapify(review.before,review.after)||review.partialRoute?.before.sources.includes('geoapify')||review.partialRoute?.after.sources.includes('geoapify'))&&<GeoapifyAttribution/>}
  {spend&&<p className="ww-small">Only checked optional stop costs are priced here. Other costs are not estimated; your trip budget and actual spending stay unchanged.</p>}

  {(review.before?.paths?.length||review.after?.paths?.length||review.partialRoute?.before.paths?.length||review.partialRoute?.after.paths?.length)?<details className="ww-walk-detail" onToggle={event=>setShowMap(event.currentTarget.open)}><summary>Compare on map</summary>
   {showMap&&<section className="ww-walk-map" aria-label="Compare routes on the map"><div className="ww-what-if-actions ww-walk-map-switch" role="group" aria-label="Map plan">{groups.map(({name})=><ActionButton key={name} aria-pressed={map===name} onClick={()=>setMap(name)}>{name}</ActionButton>)}</div>
   {mappedPaths?.length?<><VerifiedWalkMap key={map} items={map==='Suggested'?review.routeItems.after:review.routeItems.before} metric={{paths:mappedPaths}} city={city} partial={!mapped.metric}/>{!mapped.metric&&<p>Verified connections only; unverified gaps are left blank.</p>}</>:<p>There’s no verified route to show for this plan.</p>}</section>}
  </details>:null}
  <div className="ww-walk-metrics" aria-label="Compare schedules and details">{groups.map(({name,items},i)=><section key={name} className="ww-walk-card" data-proposed={i===1} aria-label={name+' schedule list'}>
    <h4>{name} schedule</h4>
    {items.length?<ol>{items.map(item=>{
     const saved=dayTimeSlot(item.time);
     const timeLabel=saved?saved.until===saved.from?item.time+' (end not set)':item.time:item.time?item.time+' (time not confirmed)':'Time not set';
     const display=itineraryDisplayTitle(item.title),draft=draftTiming?.[item.id];
     const reference=draft&&(i===1||draft.scope!=='suggested')?(draft.scope==='suggested'?'Proposed estimated visit time: ':draft.source==='estimate'?'Estimated draft reference: ':'Reviewed draft reference: ')+draft.time:'';
     return <li key={item.id} data-scroll-item><span>{timeLabel} · {display.title}</span>
      {reference&&<small className="ww-small" style={{display:'block'}}>{reference}{i===0?' (not saved)':''}</small>}
      {display.needsReview&&<small className="ww-small" style={{display:'block'}}>Place name needs review.</small>}
     </li>;
    })}</ol>:<p>No activities in this plan.</p>}
   </section>)}</div>

 </>;
}


export function WalkCard({title,metric,items,currency,fixed,original,proposed=false,details=false}:{
 title:string;metric:Pick<WalkMetric,'metres'|'seconds'|'fits'>|null;items:EditableActivity[];currency:string;fixed:readonly string[];
 original?:EditableActivity[];proposed?:boolean;details?:boolean;
}){
 return <section className="ww-walk-card" data-proposed={proposed}>
  <h4>{title}</h4>
  <dl><div><dt>Activities</dt><dd>{items.length} · {fixed.length} fixed</dd></div>
   {!details&&<><div><dt>Walking distance</dt><dd>{metric?km(metric.metres):'Not checked'}</dd></div>
   <div><dt>Estimated walking time</dt><dd>{metric?min(metric.seconds):'Not checked'}</dd></div></>}
   {details&&<div><dt>Saved activity estimates</dt><dd>{savedEstimateLabel(items,currency)}</dd></div>}</dl>
  {metric?.fits===false&&<small>Not enough walking time between stops.</small>}
  {details&&(items.length?<ScrollablePanel label={title+' activity list'} initialItems={4} mobileOnly><ol className="ww-walk-timeline" tabIndex={items.length>5?0:undefined} aria-label={title+' activity order'}>
   {items.map((item,index)=>{
    const previous=original?.findIndex(stop=>stop.id===item.id)??index;
    const changed=previous!==index;
    const isFixed=fixed.includes(item.id);
    return <li key={item.id} data-scroll-item data-changed={changed}>
     <span className="ww-walk-index" aria-hidden="true">{index+1}</span>
     <div><strong>{item.title}</strong><small>{item.time||'Time not set'}{changed&&original?' · was '+(original[previous]?.time??'Time not set'):''}</small></div>
     {isFixed&&<span className="ww-walk-badge"><FiLock aria-hidden="true"/> Fixed</span>}
     {changed&&<span className="ww-walk-badge">Moved</span>}
    </li>;
   })}
  </ol></ScrollablePanel>:<p>No activities planned for this day.</p>)}
 </section>;
}

function VerifiedWalkMap({items,metric,city,partial=false}:{items:EditableActivity[];metric:Pick<WalkMetric,'paths'>;city:string;partial?:boolean}){
 const [selected,setSelected]=useState<string|null>(null);
 const routeStops=useMemo(()=>items.filter(item=>!isUnpinnedMealSlot(item)),[items]);
 const stops=useMemo(()=>routeStops.flatMap((item,index)=>{
  const point=coordinate(item.place?.latitude,item.place?.longitude);
  return point?[{id:item.id,index,title:item.title,point:[point.lat,point.lng] as [number,number]}]:[];
 }),[routeStops]);
 const paths=useMemo(()=>metric.paths?.map(line=>({mode:'WALK',points:line.map(([lat,lng])=>[lat,lng] as [number,number])})),[metric.paths]);
 if(!paths?.length||!partial&&stops.length!==routeStops.length||!stops[0])return <p>Route shape not available.</p>;
 return <ItineraryMapCanvas
  comparisonPaths={paths} totalStops={stops.length} cityName={city} center={stops[0].point} stops={stops}
  selected={selected} onSelect={setSelected} view="map"/>;
}

export function WalkComparison({review,items,savedOriginal=items,city,currency,fixed,onApply,onKeep,draftPreview,stay}:{review:WalkReview;items:EditableActivity[];savedOriginal?:EditableActivity[];city:string;currency:string;fixed:readonly string[];onApply:()=>void;onKeep:()=>void;draftPreview:boolean;stay?:StaySimulation}){
 const [proposedMap,setProposedMap]=useState(false),[showDetails,setShowDetails]=useState(false),[showMap,setShowMap]=useState(false);
 const proposedItems=useMemo(()=>{
  const source=items.map((_,index)=>index);
  for(const change of review.changes)source[change.to-1]=change.from-1;
  return source.map((index,slot)=>index===slot?items[index]:{...items[index],time:items[slot].time});
 },[items,review]);
 const mapStops=(stops:EditableActivity[])=>{const scoped=review.segment?stops.slice(review.segment.from,review.segment.to+1):stops;return review.includesAccommodation?stayRouteRows(scoped,stay,review.includeHotelDeparture===true).items:scoped;};
 const seconds=review.original.seconds-review.proposed.seconds;
 const displayedMinutes=Math.abs(Math.ceil(review.original.seconds/60)-Math.ceil(review.proposed.seconds/60));
 const changedTime=seconds===0?'Same walking time':(displayedMinutes?durationLabel(displayedMinutes):'Less than a minute')+(seconds>0?' less walking time':' more walking time');
 return <>
  <h3>Compare walking routes</h3>
  <p className="ww-small">{review.segment?<>Section only · Checked stops {review.segment.from+1}–{review.segment.to+1} only. The rest of the day stays unchanged.</>:<>{review.accommodationIncomplete?'Activity route only · Accommodation route incomplete':(review.remainingOnly?'Remaining walking legs checked':'Whole day · All scheduled walking legs checked')+(review.includesAccommodation?' including selected accommodation endpoints':'')}.</>}</p>
  {(review.original.mealDetourUnverified||review.proposed.mealDetourUnverified)&&<p className="ww-small">{mealDetourNote}</p>}
  <p className="ww-walk-gain"><strong>{km(review.original.metres-review.proposed.metres)} less walking</strong><span>{changedTime}</span></p>
  <div className="ww-walk-metrics ww-what-if-decision"><div className="ww-what-if-stage"><MetricTable rows={decisionComparison({original:savedOriginal,suggested:proposedItems,before:review.original,after:review.proposed,currency,kind:'walk',routeLabel:'Walking distance'}).rows}/>
  {usesGeoapify(review.original,review.proposed,review.simple)&&<GeoapifyAttribution/>}
  </div><div className="ww-what-if-stage">
  {!review.segment&&<p>All stops kept. The shorter route fits the time between stops.</p>}
  <p className="ww-small">Walking time is estimated on checked legs. Saved activity estimates do not change actual payments.</p>
 <div className="ww-what-if-actions">
  {review.accommodationIncomplete?<p>Activity-only or partial walking preview. A complete hotel route could not be checked; My Itinerary is unchanged.</p>:draftPreview?<p>Preview with draft times. My Itinerary is unchanged.</p>:<ActionButton variant="primary" onClick={onApply}>Use this plan</ActionButton>}
  <ActionButton onClick={onKeep}>Keep original</ActionButton>
 </div>
  <ol className="ww-walk-changes" aria-label="Suggested stop changes">
   {[...review.changes].sort((a,b)=>a.to-b.to).map(move=><li key={move.to}><strong>{move.to}. {move.title}</strong> <span>{move.before} → {move.after} · Reordered for the shorter checked walk.</span></li>)}
  </ol>
  </div></div>
  {review.original.paths?.length&&review.proposed.paths?.length?<details className="ww-walk-detail" onToggle={event=>setShowMap(event.currentTarget.open)}>
   <summary>Compare on map</summary>
   {showMap&&<section className="ww-walk-map" aria-label="Compare routes on the map">
    <div className="ww-view-tabs ww-walk-map-switch" role="group" aria-label="Map plan">
     <button type="button" aria-pressed={!proposedMap} onClick={()=>setProposedMap(false)}>Original Plan</button>
     <button type="button" aria-pressed={proposedMap} onClick={()=>setProposedMap(true)}>Suggested Plan</button>
    </div>
    <VerifiedWalkMap key={String(proposedMap)} items={mapStops(proposedMap?proposedItems:items)} metric={proposedMap?review.proposed:review.original} city={city}/>
   </section>}
  </details>:null}
  <details className="ww-walk-detail" onToggle={event=>setShowDetails(event.currentTarget.open)}><summary>Compare schedules and details</summary>
   {showDetails&&<div className="ww-what-if-stage">
    <div className="ww-walk-metrics">
     <WalkCard title="Original Plan" metric={null} items={savedOriginal} currency={currency} fixed={fixed} details/>
     <WalkCard title="Suggested Plan" metric={null} items={proposedItems} currency={currency} fixed={fixed} original={items} proposed details/>
    </div>
  <h4>What was checked?</h4>
   <p>{review.checked} orders checked against the walking network ({[...new Set([...review.original.sources,...review.proposed.sources])].join(', ')}). {!review.segment&&<>The first fully verified swap was {km(review.simple.metres)} and about {min(review.simple.seconds)} walking{review.simple.fits?'.':', but did not fit the schedule.'} </>}This is the best checked option, not a guarantee of the shortest possible route.</p>
   {review.skipped>0&&<p>{review.skipped} {review.skipped===1?"alternative was":"alternatives were"} skipped because the walking service couldn’t verify every leg.</p>}
   <p>Opening hours and new prices are unverified. No estimates, payments or bookings were changed. Walking times are estimates.</p>
  </div>}
  </details>

 </>;
}
