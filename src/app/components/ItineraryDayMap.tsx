import ScrollablePanel from './ScrollablePanel';
import {createPortal} from 'react-dom';
import {itineraryDisplayTitle} from '../../utils/itineraryDisplayTitle';
import {isPinOutsideTripCity} from '../../utils/itineraryDestination';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {LatLngTuple} from 'leaflet';
import type {DragEvent,ReactNode} from 'react';
import type {EditableActivity} from '../../utils/pipItinerary.mjs';
import {FiArrowDown,FiArrowUp,FiMapPin,FiList,FiChevronDown,FiChevronUp} from 'react-icons/fi';
import { coordinate } from '../../utils/mapData.mjs';
import 'leaflet/dist/leaflet.css';
import './itineraryDayMap.css';
import ItineraryMapCanvas from './ItineraryMapCanvas';
import type {Stop,View} from './ItineraryMapCanvas';
import {addStayRouteStops,type StayDayAnchors} from '../../utils/stayRouting';

type Side = 'before'|'after';
const dropSide=(event: DragEvent<HTMLElement>): Side=>{const box=event.currentTarget.getBoundingClientRect();return event.clientY<box.y+box.height/2?'before':'after';};

export default function ItineraryDayMap({items,children,city,destinationName,resolvingDestination=false,onReorder,onApplyOrder,lockedStopIds,routeDate,stayAnchors,initialView='list',panel,onOpenMap,onOpenItinerary,scheduleFooter,routeToggleHost,routeControlsHost}: {
 routeToggleHost?:HTMLElement|null;routeControlsHost?:HTMLElement|null;
 items: EditableActivity[];
 city?: {name:string;lat:number;lng:number;country?:string;holidaySubdivision?:string}|null;
 destinationName?: string;
 resolvingDestination?:boolean;
 children: (item: EditableActivity, showOnMap: () => void) => ReactNode;
 scheduleFooter?:ReactNode;
 initialView?:View;
 panel?: 'day'|'map'|'inactive';
 onOpenMap?:()=>void;
 onOpenItinerary?:()=>void;
 routeDate?:string;
 stayAnchors?:StayDayAnchors;
 onApplyOrder?: (ids:string[])=>void;
 lockedStopIds?: ReadonlySet<string>;
 onReorder?: (stopId: string,anchorId: string,side: Side)=>void;
}){
 const breakpoint=panel===undefined?'(max-width: 700px)':'(max-width: 959px)';
 const [mobile,setMobile]=useState(()=>window.matchMedia(breakpoint).matches);
 useEffect(()=>{
  const query=window.matchMedia(breakpoint);
  const change=()=>setMobile(query.matches);
  change();query.addEventListener('change',change);
  return ()=>query.removeEventListener('change',change);
 },[breakpoint]);
 const [selected,setSelected]=useState<string|null>(null);
 const [fallbackView,setView]=useState<View>(initialView);
 const view=panel===undefined?fallbackView:panel==='map'?'map':'list';
 const [mapOpened,setMapOpened]=useState(panel==='map');
 const [routeListOpen,setRouteListOpen]=useState(!mobile);
 const workbench=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(!mobile||!workbench.current)return;const target=workbench.current;const onToggle=(e:Event)=>{if(e.target instanceof HTMLDetailsElement&&e.target.classList.contains('ww-route-results-tray')&&e.target.open)setRouteListOpen(false);};target.addEventListener('toggle',onToggle,true);return()=>target.removeEventListener('toggle',onToggle,true);},[mobile]);
 useEffect(()=>setRouteListOpen(!mobile),[mobile]);
 useEffect(()=>{
  if(panel!=='map'||!workbench.current)return;
  const root=workbench.current;
  const measure=()=>{
   const canvas=root.querySelector<HTMLElement>('.ww-myplan-map-surface');
   if(!canvas||!canvas.clientWidth)return;
   const top=canvas.getBoundingClientRect().top+window.scrollY;
   const height=Math.max(mobile?340:380,Math.floor(window.innerHeight-top-42));
   root.style.setProperty('--ww-route-map-height',height+'px');
  };
  const observer=new ResizeObserver(measure);
  const toolbar=routeControlsHost??root.querySelector('.ww-route-dock');if(toolbar)observer.observe(toolbar);
  const shell=root.closest('.ww-shell');if(shell)observer.observe(shell);
  const frame=requestAnimationFrame(measure);
  window.addEventListener('resize',measure);
  return()=>{cancelAnimationFrame(frame);observer.disconnect();window.removeEventListener('resize',measure);};
 },[panel,mobile,mapOpened,routeControlsHost]);
 const focusMap=useRef(false);
 const mapTitle=useRef<HTMLHeadingElement|null>(null);
 useEffect(()=>{
  if(panel!=='map')return;
  setMapOpened(true);
  if(panel==='map'&&focusMap.current){focusMap.current=false;mapTitle.current?.focus();}
 },[panel,mobile]);
 const [showOrder,setShowOrder]=useState(false);
 const dragging=useRef<string|null>(null);
 const [drop,setDrop]=useState<{id:string;side:Side}|null>(null);
 const canReorder=Boolean(onReorder&&items.length>1);
 function step(index:number,delta:-1|1,button:HTMLButtonElement){
  const item=items[index],anchor=items[index+delta];
  if(!item||!anchor)return;
  onReorder?.(item.id,anchor.id,delta<0?'before':'after');
  // Sorting may move the actual focused DOM node. Keep it available for the next step.
  window.requestAnimationFrame(()=>{if(button.isConnected){button.focus({preventScroll:true});button.scrollIntoView({block:'nearest'});}});
 }
 function clearDrag(){dragging.current=null;setDrop(null);}
 function dragOver(event:DragEvent<HTMLLIElement>,id:string){
  if(!dragging.current)return;
  if(dragging.current===id){setDrop(null);return;}
  event.preventDefault();
  event.dataTransfer.dropEffect='move';
  const side=dropSide(event);
  setDrop(current=>current?.id===id&&current.side===side?current:{id,side});
 }
 function dropOn(event:DragEvent<HTMLLIElement>,id:string){
  const from=dragging.current;
  if(!from)return;
  event.preventDefault();
  const side=dropSide(event);
  clearDrag();
  if(from!==id)onReorder?.(from,id,side);
 }

 const stops=useMemo(()=>items.flatMap<Stop>((item,index)=>{
  if(isPinOutsideTripCity(city,item.place))return [];
  const point=coordinate(item.place?.latitude,item.place?.longitude);
  return point?[{id:item.id,index,point:[point.lat,point.lng],title:itineraryDisplayTitle(item.place?.name??item.title).title,time:item.time,locked:Boolean(item.eventListing||lockedStopIds?.has(item.id))}]:[];
 }),[items,city,lockedStopIds]);
 const route=useMemo(()=>addStayRouteStops(stops,items.length,stayAnchors,items.map(i=>i.id)),[stops,items,stayAnchors]);
 const lat=city?.lat,lng=city?.lng;
 const fallbackCenter=useMemo<LatLngTuple|null>(()=>{
  const point=coordinate(lat,lng);return point?[point.lat,point.lng]:null;
 },[lat,lng]);
 const center=route.stops[0]?.point??fallbackCenter;
 const selectedStop=route.stops.find(stop=>stop.id===selected);
 function selectStop(id: string){
  setSelected(id);
  if(panel==='map'){if(mobile){const tray=workbench.current?.querySelector<HTMLDetailsElement>('.ww-route-results-tray');if(tray)tray.open=false;}setRouteListOpen(true);}
  // A marker is paired to the list row even when the desktop list is scrolled.
  if(panel==='map'||!mobile)requestAnimationFrame(()=>{
   const list=panel==='map'?document.getElementById('ww-route-stop-list'):document.querySelector<HTMLElement>('.ww-studio-workbench .ww-itinerary-list-pane')??document.getElementById('ww-trip-stop-list');
   const row=document.getElementById((panel==='map'?'ww-route-stop-':'ww-trip-stop-')+id);
   if(list&&row){
    const y=row.getBoundingClientRect().top-list.getBoundingClientRect().top+list.scrollTop;
    if(y<list.scrollTop||y+row.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTo({top:y,behavior:'auto'});
   }
  });
 }

 const routeToggle=<button type="button" className="ww-route-list-toggle ww-control" data-variant="secondary" aria-expanded={routeListOpen} aria-controls="ww-route-stop-list" onClick={()=>{if(!routeListOpen&&mobile){const tray=workbench.current?.querySelector<HTMLDetailsElement>('.ww-route-results-tray');if(tray)tray.open=false;}setRouteListOpen(v=>!v);}}><FiList aria-hidden="true"/> {routeListOpen?'Hide stops':'Show stops'} <span>· {items.length}</span>{routeListOpen?<FiChevronDown aria-hidden="true"/>:<FiChevronUp aria-hidden="true"/>}</button>;
 const stopList=<ol id="ww-trip-stop-list" className="ww-itinerary-stops" aria-label="Stops for this day" tabIndex={items.length?0:undefined}>
     {items.map((item,index)=><li id={'ww-trip-stop-'+item.id} key={item.id} data-scroll-item
      className={[selected===item.id?'ww-active-itinerary-stop':'',drop?.id===item.id?'ww-itinerary-drop-'+drop.side:''].filter(Boolean).join(' ')}
      onDragOver={event=>dragOver(event,item.id)} onDrop={event=>dropOn(event,item.id)}>
      <div className="ww-itinerary-index-area">
       <span className="ww-itinerary-index" aria-hidden="true">{index+1}</span>
       {showOrder&&canReorder&&<button type="button" className="ww-secondary ww-itinerary-grip" draggable aria-label={'Drag '+itineraryDisplayTitle(item.title).title+' to reorder'}
        title="Drag to reorder, or press the Up or Down arrow key"
        onDragStart={event=>{dragging.current=item.id;event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain','itinerary-stop');}}
        onDragEnd={clearDrag}
        onKeyDown={event=>{if(event.key==='ArrowUp'||event.key==='ArrowDown'){event.preventDefault();step(index,event.key==='ArrowUp'?-1:1,event.currentTarget);}}}>
        <span aria-hidden="true">⠿</span>
       </button>}
      </div>
      {children(item,()=>{selectStop(item.id);if(onOpenMap){focusMap.current=true;onOpenMap();}else setView('map');})}
      {showOrder&&canReorder&&<div className="ww-itinerary-order-controls" role="group" aria-label={'Reorder '+itineraryDisplayTitle(item.title).title}>
       <button type="button" className="ww-secondary" aria-label={'Move '+itineraryDisplayTitle(item.title).title+' up'} aria-disabled={index===0} onClick={event=>step(index,-1,event.currentTarget)}><FiArrowUp aria-hidden="true"/> Move up</button>
       <button type="button" className="ww-secondary" aria-label={'Move '+itineraryDisplayTitle(item.title).title+' down'} aria-disabled={index===items.length-1} onClick={event=>step(index,1,event.currentTarget)}><FiArrowDown aria-hidden="true"/> Move down</button>
      </div>}
     </li>)}
    </ol>;
 return <>
  {panel===undefined&&<div className="ww-itinerary-view-toggle" aria-label="Day view">
   <button type="button" aria-pressed={view==='list'} onClick={()=>setView('list')}>List</button>
   <button type="button" aria-pressed={view==='map'} onClick={()=>setView('map')}>Map</button>
  </div>}
  <div ref={workbench} className={'ww-itinerary-workspace ww-itinerary-show-'+view+(panel===undefined?'':' ww-itinerary-split')+((panel==='day'||panel==='map')?' ww-fieldnotes-day ww-studio-workbench':'')+(panel==='map'?' ww-routes-workspace'+(routeListOpen?'':' ww-routes-list-collapsed'):panel==='day'?' ww-itinerary-only'+(showOrder?' ww-order-active':''):'')}>

   <section className="ww-itinerary-list-pane" aria-label="Schedule" hidden={panel!==undefined&&panel!=='day'}>
    <div className="ww-itinerary-pane-title"><h3>{panel===undefined?'Schedule':'Itinerary'}</h3><span>{items.length} {items.length===1?'stop':'stops'}</span>

     {canReorder&&<button type="button" className="ww-secondary ww-order-toggle" aria-pressed={showOrder} aria-controls="ww-trip-stop-list" onClick={()=>setShowOrder(current=>!current)}>{showOrder?'Done reordering':'Reorder stops'}</button>}
    </div>
    {!items.length&&<p className="ww-itinerary-empty">No stops planned. Leave this day open or use <strong>Add stop</strong> to make a plan.</p>}
    {panel===undefined?<ScrollablePanel label="Daily schedule list" initialItems={3} resetKey={routeDate} mobileOnly>{stopList}</ScrollablePanel>:stopList}
    {panel!=='day'&&scheduleFooter}
   </section>
   {panel==='day'&&(!mobile||scheduleFooter)&&<aside className="ww-itinerary-day-brief" aria-label="Day overview">{!mobile&&<><h3>Day at a glance</h3><dl><div><dt>Planned stops</dt><dd>{items.length}</dd></div><div><dt>Times to confirm</dt><dd>{items.filter(item=>!/^\d{2}:\d{2}$/.test(item.time??'')).length}</dd></div><div><dt>Locations to confirm</dt><dd>{items.length-stops.length}</dd></div></dl></>}{scheduleFooter}</aside>}
   {panel==='map'&&!mobile&&routeToggleHost&&createPortal(routeToggle,routeToggleHost)}
   {panel==='map'&&<aside hidden={!mobile&&!!routeToggleHost&&!routeListOpen} className="ww-routes-stop-drawer ww-panel" aria-label="Map stops">{(mobile||!routeToggleHost)&&routeToggle}<ol id="ww-route-stop-list" hidden={!routeListOpen} className="ww-routes-stop-list ww-itinerary-stops">{items.map((item,index)=>{const pinned=stops.some(stop=>stop.id===item.id),title=itineraryDisplayTitle(item.title).title;return <li key={item.id} id={'ww-route-stop-'+item.id} className={selected===item.id?'ww-active-itinerary-stop':''}><button type="button" className="ww-route-stop-focus" disabled={!pinned} aria-pressed={pinned?selected===item.id:undefined} onClick={()=>selectStop(item.id)}><span className="ww-itinerary-index">{index+1}</span><span><strong>{title}</strong><small>{item.time||'Time not set'} · {pinned?item.category:'No map pin'}</small></span></button>{!pinned&&onOpenItinerary&&<button type="button" className="ww-control" data-variant="text" onClick={onOpenItinerary}>Confirm in itinerary</button>}</li>})}</ol></aside>}
   {(panel===undefined||panel==='map'||mapOpened)&&<section hidden={panel!==undefined&&panel!=='map'} className="ww-itinerary-map-pane ww-route-map-pane" aria-label={panel!==undefined?undefined:"Map of this day's confirmed stops"}>
    <div className={panel==='map'?'ww-plan-sr':'ww-itinerary-pane-title'}><h3 ref={mapTitle} tabIndex={panel===undefined?undefined:-1}>Map</h3><span>{stops.length} pinned{items.length>stops.length?' · '+(items.length-stops.length)+' without a map pin':''}</span></div>
    {center?<><ItineraryMapCanvas routeBlocked={stayAnchors?.needsChoice} totalStops={route.totalStops} onApplyOrder={stops.length===items.length&&onApplyOrder?ids=>onApplyOrder(ids.filter(id=>!route.hotelIds.has(id))):undefined} routeDate={routeDate} cityName={destinationName?.trim()||city?.name||''} transportLocation={{name:city?.name||destinationName||'',point:[(fallbackCenter??center)[0],(fallbackCenter??center)[1]],country:city?.country,subdivision:city?.holidaySubdivision}} center={center} stops={route.stops} selected={selected} onSelect={selectStop} onClearSelection={()=>setSelected(null)} view={view} active={panel===undefined||panel==='map'} routeDock={panel!==undefined} routeSurface={panel} routeMobile={mobile} toolbarHost={routeControlsHost}/>
     {!route.stops.length&&<div className="ww-itinerary-unpinned-note"><h4>No stops pinned yet</h4><p>Showing the {city?.name} city map. Your unpinned stops stay in the schedule.</p></div>}
    </>:<div className="ww-itinerary-map-empty"><FiMapPin aria-hidden="true"/><h3>No stops pinned yet</h3>
     <p role="status">{resolvingDestination?'Finding the saved destination on the map…':'The saved destination could not be verified on the map. Unpinned stops stay in your schedule.'}</p></div>}
    {items.length>stops.length&&<details className="ww-map-route-note"><summary>{items.length-stops.length} {items.length-stops.length===1?'stop needs':'stops need'} a confirmed map location</summary><p>{items.flatMap((item,index)=>stops.some(stop=>stop.index===index)?[]:[`${index+1}. ${itineraryDisplayTitle(item.title).title}`]).join('; ')}</p>{onOpenItinerary&&<button type="button" className="ww-control" data-variant="text" onClick={onOpenItinerary}>Review stops in My Itinerary</button>}</details>}
    {selectedStop&&<p className="ww-small ww-itinerary-selected-stop" role="status">{route.hotelIds.has(selectedStop.id)?selectedStop.title:`Stop ${items.findIndex(i=>i.id===selectedStop.id)+1}: ${selectedStop.title}`}</p>}
   </section>}
  </div>
 </>;
}
