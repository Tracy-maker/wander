import type {EventCity,EventFeed,EventListing} from './eventCities.mjs';
import type {SavedItinerary} from './pipItinerary.mjs';
import {scheduledEvent,MAX_DAY_STOPS,MAX_TRIP_STOPS} from './pipItinerary.mjs';
import {eventItem,eventHoursForDate,eventOccursOn} from './tripPlan.mjs';
import {coordinate} from './mapData.mjs';
import {distanceKm} from './discovery.mjs';
import {dayTimeSlot} from './itineraryEditor.mjs';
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
  return item&&listing&&(!listing.verifiedSchedule||listing.verifiedSchedule.zone===city.zone)?[{e,item,listing,pin}]:[];
 });
 return days.map(day=>{
  if(day.localityIssue||weather.has(day.date))return day;
  const original=plan.days.find(d=>d.id===day.id);
  if(!original)return day;
  // Keep existing named suggestions when evidence is sparse, but a matching
  // published event is a meaningful alternative for one daytime sight.
  const choices=day.slots.filter(s=>s.activity.category==='Sightseeing');
  const ordered=[...choices].sort((a,b)=>Number(Boolean(b.open))-Number(Boolean(a.open)));
  for(const slot of ordered){
   if(slot.open&&(room<=0||original.items.length+day.slots.filter(s=>!s.open).length>=MAX_DAY_STOPS))continue;
   const at=dayTimeSlot(slot.activity.time);
   if(!at)continue;
   const match=listings.find(({e,item,listing})=>{
    if(taken.has(item.id)||!eventOccursOn(listing,day.date)||preferFree&&slot.activity.priceEvidence?.kind==='listed-free-admission'&&e.cost!=='free')return false;
    const hours=eventHoursForDate(listing,day.date);
    if(hours){const opens=dayTimeSlot(hours.opens),closes=dayTimeSlot(hours.closes);return !!opens&&!!closes&&at.from>=opens.from&&at.until<=closes.from&&at.from<closes.from;}
    // For an ordinary single-date listing only use the actual published
    // start, when it exactly matches the existing slot. No guessed hours.
    return listing.start===listing.end&&e.localStartTime===slot.activity.time;
   });
   if(!match)continue;
   taken.add(match.item.id);if(slot.open)room--;
   const replacement:TripSlot={id:slot.id,dayId:slot.dayId,label:slot.label,source:match.e.source!+' · listed event; check admission and venue before visiting',
    activity:{title:match.item.name,time:slot.activity.time,category:'Event',estimate:null,eventListing:match.listing,
      place:{id:match.item.id,name:match.item.name,latitude:match.pin.lat,longitude:match.pin.lng}}};
   return {...day,slots:day.slots.map(s=>s.id===slot.id?replacement:s)};
  }
  return day;
 });
}
