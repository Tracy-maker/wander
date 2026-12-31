import {useEffect,useRef} from 'react';
import type {ReactNode} from 'react';
import {FiChevronLeft,FiChevronRight} from 'react-icons/fi';
import {ActionButton} from '../design/ActionButton';
import ItineraryCalendar from './ItineraryCalendar';
const weekday=new Intl.DateTimeFormat('en-AU',{weekday:'short',timeZone:'UTC'});
const shortDate=new Intl.DateTimeFormat('en-AU',{day:'numeric',month:'short',timeZone:'UTC'});
/** A shared, horizontally scrollable itinerary navigator. The full calendar
 * remains a separate action and selection uses each workspace's existing command. */
export default function TripDayBar({dates,dayIds,active,onSelect,preview=false,onDayPicked,calendarActions,weekRail=false,label='Choose itinerary day'}:{dates:string[];dayIds:readonly string[];active:number;onSelect:(index:number)=>void;preview?:boolean;onDayPicked?:()=>void;calendarActions?:ReactNode;weekRail?:boolean;label?:string}){
 const strip=useRef<HTMLDivElement>(null);
 useEffect(()=>{const root=strip.current,selected=root?.querySelector<HTMLElement>('[aria-current=date]');if(!root||!selected)return;const outer=root.getBoundingClientRect(),inner=selected.getBoundingClientRect();if(inner.left<outer.left)root.scrollLeft+=inner.left-outer.left-4;else if(inner.right>outer.right)root.scrollLeft+=inner.right-outer.right+4;},[active,dates.length]);
 const choose=(i:number)=>{if(i!==active&&i>=0&&i<dates.length){onSelect(i);onDayPicked?.();}};
 return <div className={"ww-trip-day-bar"+(weekRail?" ww-trip-week-bar":"")} data-complete-week={weekRail&&dates.length<=7?true:undefined} role="group" aria-label={label}>
  <ActionButton variant="secondary" className="ww-date-step" aria-label="Previous day" disabled={active===0} onClick={()=>choose(active-1)}><FiChevronLeft aria-hidden="true"/></ActionButton>
  <div className="ww-trip-date-strip" ref={strip} aria-label="Trip dates">
   {dates.map((date,i)=>{const d=new Date(date+'T12:00:00Z');return <ActionButton key={dayIds[i]||date} variant={i===active?"primary":"tab"} className="ww-trip-date-tab" aria-current={i===active?'date':undefined} aria-label={'Day '+(i+1)+' · '+date} onClick={()=>choose(i)}><small>{weekday.format(d)} · Day {i+1}</small><strong>{shortDate.format(d)}</strong></ActionButton>})}
  </div>
  <ActionButton variant="secondary" className="ww-date-step" aria-label="Next day" disabled={active===dates.length-1} onClick={()=>choose(active+1)}><FiChevronRight aria-hidden="true"/></ActionButton>
  <ItineraryCalendar surface="calendar" dayIds={dayIds} dates={dates} active={active} onSelect={onSelect} accommodation="" transport="" preview={preview} calendarActions={calendarActions} onDayPicked={()=>onDayPicked?.()}/>
 </div>;
}
