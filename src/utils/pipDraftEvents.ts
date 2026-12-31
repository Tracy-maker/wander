import type {EventCity,EventFeed,EventListing} from './eventCities.mjs';
import type {SavedItinerary} from './pipItinerary.mjs';
import {scheduledEvent,MAX_DAY_STOPS,MAX_TRIP_STOPS} from './pipItinerary.mjs';
import {eventItem,eventHoursForDate,eventOccursOn,eventListedClock} from './tripPlan.mjs';
import {coordinate} from './mapData.mjs';
import {distanceKm} from './discovery.mjs';
import {dayTimeSlot,slotsOverlap} from './itineraryEditor.mjs';
import {draftBudgetPolicy,type TripDraftDay,type TripSlot} from './pipFillTrip.ts';
import type {TripWeatherByDate} from './tripWeather';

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
   const match=listings.find(({e,item,listing})=>{
    if(taken.has(item.id)||!eventOccursOn(listing,day.date)||preferFree&&slot.activity.priceEvidence?.kind==='listed-free-admission'&&e.cost!=='free')return false;
    // A new fixed interval must fit around all other retained visits and
    // existing bookings. Unknown duration or route remains unverified.
    const clock=eventListedClock(listing);
    const time=dayTimeSlot(clock||slot.activity.time);
    if(!time)return false;
    const retained=[...original.items,...day.slots.filter(s=>s.id!==slot.id).map(s=>s.activity)];
    if(retained.some(other=>{const otherSlot=dayTimeSlot(other.time);return otherSlot&&slotsOverlap(time,otherSlot);}))return false;
    const nearest=retained.flatMap(other=>{
     const point=coordinate(other.place?.latitude,other.place?.longitude),otherSlot=dayTimeSlot(other.time);return point&&otherSlot?[{point,gap:Math.abs(otherSlot.from-time.from)}]:[];
    }).sort((a,b)=>a.gap-b.gap)[0];
    // This is locality screening, not a road distance/time estimate.
    if(nearest&&distanceKm(nearest.point,item)>4)return false;
    const hours=eventHoursForDate(listing,day.date);
    if(hours){const opens=dayTimeSlot(hours.opens),closes=dayTimeSlot(hours.closes);return !!opens&&!!closes&&at.from>=opens.from&&at.until<=closes.from&&at.from<closes.from;}
    // For an ordinary single-date listing only use the actual published
    // start, when it exactly matches the existing slot. No guessed hours.
    return listing.start===listing.end&&time.from===at.from&&!!clock;
   });
   if(!match)continue;
   taken.add(match.item.id);if(slot.open)room--;
   const replacement:TripSlot={id:slot.id,dayId:slot.dayId,label:slot.label,source:match.e.source!+' · listed event; confirm admission, duration and travel before visiting',
    activity:{title:match.item.name,time:eventListedClock(match.listing)||slot.activity.time,category:'Event',estimate:null,eventListing:match.listing,
      place:{id:match.item.id,name:match.item.name,latitude:match.pin.lat,longitude:match.pin.lng}}};
   return {...day,slots:day.slots.map(s=>s.id===slot.id?replacement:s)};
  }
  return day;
 });
}
