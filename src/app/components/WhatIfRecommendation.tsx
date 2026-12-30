import type {ReactNode} from 'react';
import type {EditableActivity} from '../../utils/pipItinerary.mjs';
import ScrollablePanel from './ScrollablePanel';

export const pipSuggestion="Pip’s suggestion";
export function SuggestedDay({items}:{items:EditableActivity[]}){
 return <details className="ww-walk-detail"><summary>Suggested itinerary</summary>
  <ScrollablePanel label="Suggested stops" initialItems={5} mobileItems={4} compactOnMobile><ol>
   {items.map(stop=><li data-scroll-item key={stop.id}><strong>{stop.title}</strong>{stop.time?' · '+stop.time:''}</li>)}
  </ol></ScrollablePanel>
 </details>;
}
export function SuggestedLayout({aside,children}:{aside?:ReactNode;children:ReactNode}){
 return <div className={aside?'ww-what-if-suggestion':'ww-what-if-stage'}><div className="ww-what-if-stage">{children}</div>{aside}</div>;
}
const reasons:Record<string,string>={
 rain:'Set aside for the weather.',time:'Doesn’t fit the shorter day.',
 spend:'Left out to reduce the estimated cost.',skip:'Skipped for this comparison.',
 sleep:'Doesn’t fit the requested time window.',walk:'Left out of the shorter route.',
};
export function LaterStops({stops,draft=false,canApply=true,actions}:{stops:readonly {stop:EditableActivity;kind:string}[];draft?:boolean;canApply?:boolean;actions?:(id:string)=>ReactNode}){
 if(!stops.length)return null;
 return <aside className="ww-walk-card" aria-label="Still want to visit?">
  <h4>Still want to visit?</h4>
  <p className="ww-small">{draft?canApply?'Use this plan to keep these places for later.':'These visits would be set aside in this preview. My Itinerary is unchanged.':'Places saved for later in this trip.'}</p>
  <ScrollablePanel label="Places for later" initialItems={4} mobileItems={3} compactOnMobile>
   <ul className="ww-time-issues">{stops.map(({stop,kind})=><li key={stop.id} data-scroll-item>
    <div><strong>{stop.title}</strong><p className="ww-small">{reasons[kind]??'Saved for later.'}</p></div>{actions?.(stop.id)}
   </li>)}</ul>
  </ScrollablePanel>
 </aside>;
}
