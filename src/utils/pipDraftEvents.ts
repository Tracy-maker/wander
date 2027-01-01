import type {EventCity,EventFeed,EventListing} from './eventCities.mjs';
import type {SavedItinerary} from './pipItinerary.mjs';
import {scheduledEvent,MAX_DAY_STOPS,MAX_TRIP_STOPS} from './pipItinerary.mjs';
import {eventItem,eventHoursForDate,eventOccursOn,eventListedClock} from './tripPlan.mjs';
import {coordinate} from './mapData.mjs';
import {distanceKm} from './discovery.mjs';
import {dayTimeSlot} from './itineraryEditor.mjs';
import {draftBudgetPolicy,pipVisitSpan,pipVisitFit,type TripDraftDay,type TripSlot,type TripSlotFeasibility} from './pipFillTrip.ts';
import type {TripWeatherByDate} from './tripWeather';
import {visitDurationMinutes} from './itineraryVisitFeasibility.ts';
const clockLabel=(minute:number)=>Math.floor(minute/60).toString().padStart(2,'0')+':'+(minute%60).toString().padStart(2,'0');

// Only a fresh, dated listing with a source, venue pin and admissible local
// time can occupy a sightseeing slot. No extra routes or paid-price guesses.
export function withListedDraftEvents(days:TripDraftDay[],plan:SavedItinerary,city:EventCity,feed:EventFeed|undefined,weather:TripWeatherByDate):TripDraftDay[]{
 if(!feed||feed.stale||plan.planningPreferences?.sight==='skip')return days;
 const {freeEventsOnly,preferFree}=draftBudgetPolicy(plan);
 const taken=new Set(plan.days.flatMap(d=>d.items.flatMap(i=>[i.eventListing?.id,i.place?.id].filter(Boolean))));
 let room=MAX_TRIP_STOPS-plan.days.reduce((n,d)=>n+d.items.length,0)-days.reduce((n,d)=>n+d.slots.filter(s=>!s.open).length,0);
 const listings=feed.events.slice(0,120).flatMap((e:EventListing)=>{
  if(!e||typeof e!=='object'||typeof e.id!=='string'||e.scheduleUnverified||typeof e.source!=='string'||!e.source.trim())return [];
  const pin=coordinate(e.latitude,e.longitude);
  if(!pin||distanceKm(city,pin)>12||freeEventsOnly&&e.cost!=='free')return [];
  const item=eventItem(e,city),listing=scheduledEvent(item);
  return item&&listing&&((!listing.verifiedSchedule||listing.verifiedSchedule.zone===city.zone)&&(!listing.listedTime||listing.listedTime.zone===city.zone))?[{e,item,listing,pin}]:[];
 });
 return days.map(day=>{
  if(day.localityIssue||weather.has(day.date))return day;
  const original=plan.days.find(d=>d.id===day.id);
  if(!original)return day;
  // Keep existing named suggestions when evidence is sparse, but a matching
  // published event is a meaningful alternative for one daytime sight.
  const choices=day.slots.filter(s=>s.activity.category==='Sightseeing'&&!s.source.startsWith('Your favorites')&&!(plan.budgetScope?.mustDo??[]).some(name=>name.trim().toLocaleLowerCase()===s.activity.title.trim().toLocaleLowerCase()));
  const ordered=[...choices].sort((a,b)=>Number(Boolean(b.open))-Number(Boolean(a.open)));
  for(const slot of ordered){
   if(slot.open&&(room<=0||original.items.length+day.slots.filter(s=>!s.open).length>=MAX_DAY_STOPS))continue;
   const at=dayTimeSlot(slot.activity.time);
   if(!at)continue;
   const match=listings.flatMap<(typeof listings)[number]&{time:string;feasibility?:TripSlotFeasibility}>(({e,item,listing,pin})=>{
    if(taken.has(item.id)||!eventOccursOn(listing,day.date)||preferFree&&slot.activity.priceEvidence?.kind==='listed-free-admission'&&e.cost!=='free')return [];
    const listed=eventListedClock(listing),published=dayTimeSlot(listed),hours=eventHoursForDate(listing,day.date);
    const place={id:item.id,name:item.name,latitude:pin.lat,longitude:pin.lng};
    const activity={title:item.name,time:'',category:'Event',estimate:null,eventListing:listing,place};
    const retained=[...original.items,...day.slots.filter(s=>s.id!==slot.id&&!s.open).map(s=>s.activity)];
    // Do not guess the time of retained untimed commitments or duration of
    // an existing start-only event. These require separate confirmation.
    if(retained.some(other=>!dayTimeSlot(other.time)||other.eventListing&&dayTimeSlot(other.time)?.from===dayTimeSlot(other.time)?.until))return [];
    if(published){
     if(listing.start!==listing.end||published.from!==at.from)return [];
     if(published.from===published.until){
      // A published start with no duration can be listed alone, but cannot
      // be treated as a full known interval around other visits.
      return retained.length?[]:[{e,item,listing,pin,time:listed,feasibility:undefined}];
     }
    }else if(!hours)return [];
    const duration=published?published.until-published.from:slot.feasibility?.durationMinutes??visitDurationMinutes(activity);
    const span={from:at.from,until:at.from+duration};
    if(hours){
     const opens=dayTimeSlot(hours.opens),closes=hours.closes==='24:00'?1440:dayTimeSlot(hours.closes)?.from;
     if(!opens||closes===undefined||span.from<opens.from||span.until>closes)return [];
    }
    if(span.until>1439)return [];
    const fit=pipVisitFit(activity,span,retained.flatMap(other=>{const time=pipVisitSpan(other);return time?[{activity:other,...time}]:[];}),city,day.date,plan.transport??'');
    if(!fit.fits)return [];
    const feasibility:TripSlotFeasibility={durationMinutes:duration,duration:published?'listed':'estimate',hours:'event-listed',travelBefore:fit.travelBefore,warnings:fit.uncheckedTravel?['Neighboring transfer still needs a route check.']:[]};
    return [{e,item,listing,pin,time:listed||clockLabel(span.from)+'–'+clockLabel(span.until),feasibility}];
   })[0];
   if(!match)continue;
   taken.add(match.item.id);if(slot.open)room--;
   const replacement:TripSlot={id:slot.id,dayId:slot.dayId,label:slot.label,source:match.e.source!+' · listed event; confirm admission, duration and travel before visiting',
    ...(match.feasibility?{feasibility:match.feasibility}:{}),activity:{title:match.item.name,time:match.time,category:'Event',estimate:null,eventListing:match.listing,
      place:{id:match.item.id,name:match.item.name,latitude:match.pin.lat,longitude:match.pin.lng}}};
   return {...day,slots:day.slots.map(s=>s.id===slot.id?replacement:s)};
  }
  return day;
 });
}
