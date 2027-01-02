import {distanceKm} from './discovery.mjs';
import {attractionPriority} from './attractionGuide.mjs';
import {coordinate} from './mapData.mjs';
import type {EventCity} from './eventCities.mjs';
import {localDate as destinationLocalDate} from './eventCities.mjs';
import {isThemeParkVisit,visitDurationMinutes,visitPlanningWindow,visitTransfer,cachedVisitTransfer,cachedVisitHours} from './itineraryVisitFeasibility.ts';
import {MAX_DAY_STOPS,MAX_TRIP_STOPS,assertArrivalChanges,assertScheduledEventChanges,tripDate} from './pipItinerary.mjs';
import {addTripStop,dayTimeSlot,slotsOverlap} from './itineraryEditor.mjs';
import type {ItineraryActivity,SavedItinerary} from './pipItinerary.mjs';
import type {MapPoint,MappedPlace} from './discovery.mjs';
import {isAccommodationFavorite} from './tripPlan.mjs';
import type {SavedPlace} from './tripPlan.mjs';
import type {TripWeatherByDate} from './tripWeather';
import {resolveStayDayAnchors} from './stayRouting.ts';
import type {StayDayChoice} from './stayRouting.ts';
import type {StayDraft} from './stayDraft';

import {buildBudgetAllocation} from './budgetAllocation.ts';
import {type TripPreferences,type TripPace} from './pipTripPreferences.ts';
export {paces,foodPreferences,sightPreferences} from './pipTripPreferences.ts';
export type {TripPreferences,TripPace} from './pipTripPreferences.ts';
const foodMatches={seafood:/seafood|fish|海鲜|海鮮/i,local:/regional|local|traditional/i,cafes:/caf[eé]|coffee|bakery/i,vegetarian:/vegetarian|vegan|素食/i,vegan:/\bvegan\b|纯素/i};
const sightMatches={outdoors:/park|garden|beach|nature|viewpoint|waterfront|trail/i,culture:/museum|gallery|art centre|culture|theatre/i,landmarks:/monument|historic|landmark|architecture|temple|castle|tower|bridge/i,family:/aquarium|zoo|playground|theme park|science cent[er]+/i};
type Slot={time:string;label:string;kind:'food'|'sight'|'evening';period:[number,number]};
const breakfast:Slot={time:'09:00',label:'Breakfast',kind:'food',period:[360,660]};
const lunch:Slot={time:'12:30',label:'Lunch',kind:'food',period:[660,900]};
const dinner:Slot={time:'18:30',label:'Dinner',kind:'food',period:[1020,1260]};
const morning:Slot={time:'10:30',label:'Morning',kind:'sight',period:[480,720]};
const morningFull:Slot={...morning,time:'10:00'};
const morningExtra:Slot={time:'11:30',label:'Late morning',kind:'sight',period:[675,750]};
const afternoon:Slot={time:'14:30',label:'Afternoon',kind:'sight',period:[720,945]};
const extra:Slot={time:'16:30',label:'Late afternoon',kind:'sight',period:[945,1080]};
const night:Slot={time:'20:30',label:'Evening',kind:'evening',period:[1200,1440]};
const clock=(minute:number)=>Math.floor(minute/60).toString().padStart(2,'0')+':'+(minute%60).toString().padStart(2,'0');
function arrivalSlots(at:number):Slot[]{
 const ready=at+60;
 // Choose by the first time the traveler can actually sit down, not by
 // landing time: an 11:50 arrival means lunch rather than breakfast at 12:50.
 const baseMeal=ready<breakfast.period[1]?breakfast:ready<lunch.period[1]?lunch:dinner;
 const baseSight=baseMeal===breakfast?morning:baseMeal===lunch?afternoon:night;
 const meal=Math.max(dayTimeSlot(baseMeal.time)!.from,ready);
 const sight=Math.max(dayTimeSlot(baseSight.time)!.from,meal+75);
 const candidates:[Slot,number][]=[[baseMeal,meal],[baseSight,sight]];
 return candidates.flatMap(([slot,minute])=>{
  return minute<=1350?[{...slot,time:clock(minute),period:[minute,Math.min(1440,minute+75)] as [number,number]}]:[];
 });
}
type Candidate={id:string;name:string;point:MapPoint;kind:'food'|'sight';tag:string;source:string;favorite:boolean;rating?:number;admission?:string;wikidata?:string;hours?:string;cuisine?:string;highlight?:number};
export type TripSlotFeasibility={durationMinutes:number;duration:'estimate'|'listed';hours:'weekly-listed'|'cached-checked'|'event-listed'|'unverified';travelBefore?:{kind:'checked'|'buffer';minutes:number};warnings:string[]};
export type TripSlot={id:string;dayId:string;label:string;source:string;activity:ItineraryActivity;open?:true;mealPlaceholder?:true;feasibility?:TripSlotFeasibility};
export type LodgingLocalityIssue='unconfirmed-stay'|'different-locality';
export type TripDraftDay={id:string;date:string;day:number;slots:TripSlot[];localityIssue?:LodgingLocalityIssue;unplaced?:{title:string;reason:string}[];notes?:string[]};
export const fillSnapshot=(plan:SavedItinerary)=>JSON.stringify([plan.id,plan.destination,plan.destinationCity,plan.startDate,plan.budgetIntent,plan.budget,plan.currency,plan.budgetScope,plan.budgetAllocation,plan.planningPreferences,plan.travelerCount,plan.accommodation,plan.transport,plan.arrival,plan.days]);
const placeKey=(name:string)=>name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const foodTag=/restaurant|food|cafe|café|coffee|bakery|diner/i;
const weekdays=['Su','Mo','Tu','We','Th','Fr','Sa'];
// Read only simple weekly listing hours. A visit must fit the *whole*
// interval, including weekday closure and split shifts. Complex expressions
// (including holiday rules) remain unknown rather than guessed open.
export function weeklyVisitHours(hours:string|undefined,date:string):{from:number;until:number}[]|null{
 const raw=hours?.trim();
 if(!raw)return null;
 if(raw==='24/7')return [{from:0,until:1440}];
 if(/^(?:off|closed)$/i.test(raw))return [];
 const day=new Date(date+'T12:00:00Z').getUTCDay();
 const minute=(text:string)=>{const [h,m]=text.split(':').map(Number);return h<=24&&m<=59&&(h<24||m===0)?h*60+m:NaN;};
 let intervals:{from:number;until:number}[]=[],closed=false;
 for(const clause of raw.split(';')){
  const match=clause.trim().match(/^(?:((?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?(?:,(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)*)\s+)?(off|\d{2}:\d{2}-\d{2}:\d{2}(?:\s*,\s*\d{2}:\d{2}-\d{2}:\d{2})*)$/);
  if(!match)return null;
  const applies=(on:number)=>!match[1]||match[1].split(',').some(part=>{const [a,b=a]=part.split('-').map(d=>weekdays.indexOf(d));return a<=b?(on>=a&&on<=b):(on>=a||on<=b);});
  if(match[2]==='off'){if(applies(day))closed=true;continue;}
  for(const span of match[2].split(',')){
   const [from,to]=span.trim().split('-').map(minute);
   if(!Number.isFinite(from)||!Number.isFinite(to)||from===to)return null;
   if(from<to){if(applies(day))intervals.push({from,until:to});}
   else{if(applies(day))intervals.push({from,until:1440});if(applies((day+6)%7))intervals.push({from:0,until:to});}
  }
 }
 if(closed)return [];
 const merged:typeof intervals=[];
 for(const interval of intervals.sort((a,b)=>a.from-b.from)){
  const last=merged.at(-1);
  if(last&&last.until>=interval.from)last.until=Math.max(last.until,interval.until);else merged.push({...interval});
 }
 return merged;
}
const sourceActivity=(p:Candidate):ItineraryActivity=>({title:p.name,category:p.tag?.replace(/[_-]/g,' ')|| (p.kind==='food'?'Food':'Sightseeing'),time:'',estimate:null,place:{id:p.id,name:p.name,latitude:p.point.lat,longitude:p.point.lng}});
export function pipVisitSpan(activity:ItineraryActivity,duration?:number){
 const slot=dayTimeSlot(activity.time);
 if(!slot)return null;
 return {from:slot.from,until:slot.until>slot.from?slot.until:slot.from+(duration??visitDurationMinutes(activity))};
}
type Occupied={activity:ItineraryActivity;from:number;until:number};
const missingCommitmentInterval=(item:ItineraryActivity)=>{const time=dayTimeSlot(item.time);return (!time||time.from===time.until)&&Boolean(item.eventListing||/\b(?:event|booking|booked|reservation|reserved|transport|flight|check.in|check.out|ticket|prepaid|fixed|locked)\b/i.test(item.category+' '+item.title));};
function occupiedActivity(activity:ItineraryActivity,duration?:number):Occupied[]{
 const span=pipVisitSpan(activity,duration);
 return span?[{activity,...span}]:[];
}
export function pipVisitFit(activity:ItineraryActivity,span:{from:number;until:number},others:readonly Occupied[],city:EventCity|null,date:string,transport:string){
 const sorted=[...others].sort((a,b)=>a.from-b.from);
 if(sorted.some(row=>slotsOverlap(row,span)))return {fits:false,reason:'The full visit overlaps an existing stop.'} as const;
 const previous=[...sorted].reverse().find(row=>row.until<=span.from),next=sorted.find(row=>row.from>=span.until);
 const transfer=(a:ItineraryActivity,b:ItineraryActivity)=>visitTransfer(a,b,city?cachedVisitTransfer(a,b,city,date,transport):undefined);
 const incoming=previous?transfer(previous.activity,activity):undefined,outgoing=next?transfer(activity,next.activity):undefined;
 if(incoming?.far||outgoing?.far)return {fits:false,reason:'An unchecked connection is more than 5 km apart on the map. Verify travel or choose a different day.'} as const;
 if(previous&&incoming&&previous.until+incoming.minutes>span.from||next&&outgoing&&span.until+outgoing.minutes>next.from)
  return {fits:false,reason:'The full visit and travel buffer do not fit around neighboring stops.'} as const;
 return {fits:true,travelBefore:incoming?{kind:incoming.unknown?'buffer' as const:'checked' as const,minutes:incoming.minutes}:undefined,uncheckedTravel:!!incoming?.unknown||!!outgoing?.unknown} as const;
}
export function tripCandidates(city:MapPoint,favorites:SavedPlace[],sights:MappedPlace[],food:MappedPlace[]):Candidate[]{
 const candidate=(id:string,name:string,lat:unknown,lng:unknown,kind:Candidate['kind'],tag:string,source:string,favorite:boolean,wikidata?:string,rating?:number,admission?:string,hours?:string,cuisine?:string,highlight?:number):Candidate[]=>{
  const point=coordinate(lat,lng);
  return point&&name.trim()&&source.trim()&&distanceKm(city,point)<=(favorite&&isThemeParkVisit({title:name,category:tag.replace(/[_-]/g,' ')})?40:PIP_LOCALITY_RADIUS_KM)?[{id,name,point,kind,tag,source,favorite,wikidata,rating,admission,hours,cuisine,highlight}]:[];
 };
 const input=[
  ...favorites.filter(p=>p.kind!=='event'&&!isAccommodationFavorite(p)).flatMap(p=>candidate(p.id,p.name,p.latitude,p.longitude,p.kind==='food'?'food':'sight',p.kind,'Your favorites',true,undefined,undefined,p.admission)),
  ...sights.filter(p=>!p.historical&&attractionPriority(p)>=0).flatMap(p=>candidate(p.id,p.name,p.latitude,p.longitude,'sight',p.kind||'',p.source||'',false,p.wikidata,p.rating??undefined,p.admission,p.hours,undefined,Math.max(0,attractionPriority(p)-2))),
  ...food.flatMap(p=>candidate(p.id,p.name,p.latitude,p.longitude,'food',p.kind||'',p.source||'',false,p.wikidata,p.rating??undefined,p.admission,p.hours,Array.isArray(p.cuisine)?p.cuisine.map(value=>typeof value==='string'?value:value.name).join(' '):p.cuisine)),
 ];
 const picked:Candidate[]=[];
 for(const c of input){
  const prior=picked.find(p=>p.id===c.id||(p.wikidata&&p.wikidata===c.wikidata)||(placeKey(p.name)===placeKey(c.name)&&distanceKm(p.point,c.point)<=.25));
  if(!prior)picked.push(c);
  else {if(!prior.hours&&c.hours)prior.hours=c.hours;if(!prior.cuisine&&c.cuisine)prior.cuisine=c.cuisine;if(c.highlight)prior.highlight=Math.max(prior.highlight??0,c.highlight);}
 }
 return picked;
}
// Catalog searches use the verified trip-city point; a distant hotel needs a
// separately verified day destination, not a fabricated city or forecast.
const PIP_LOCALITY_RADIUS_KM=12;
export type LodgingAnchor=(MapPoint&{returnPoint?:MapPoint})|{unresolved:true};
export function lodgingAnchorForPip(stays:StayDraft[],date:string,choice:StayDayChoice={}) : LodgingAnchor|null{
 const anchors=resolveStayDayAnchors(stays,date,choice);
 if(anchors.needsChoice)return {unresolved:true};
 // A single eligible stay without a confirmed point is not the same as no stay.
 // Deliberately disabled endpoints remain disabled; unrelated dates stay usable.
 const eligible=(direction:'start'|'return')=>stays.some(s=>s.checkIn&&s.checkOut&&
  (direction==='start'?s.checkIn<date&&date<=s.checkOut:s.checkIn<=date&&date<s.checkOut));
 if((choice.start!==null&&eligible('start')&&!anchors.start)||(choice.return!==null&&eligible('return')&&!anchors.return))return {unresolved:true};
 const point=(anchors.start??anchors.return)?.point,end=anchors.return?.point;
 return point?{lat:point[0],lng:point[1],...(end?{returnPoint:{lat:end[0],lng:end[1]}}:{})}:null;
}
export function pipLodgingLocalityIssue(city:MapPoint,lodging:LodgingAnchor|null|undefined):LodgingLocalityIssue|null{
 if(!lodging)return null;
 if('unresolved' in lodging)return 'unconfirmed-stay';
 const start=coordinate(lodging.lat,lodging.lng),end=lodging.returnPoint?coordinate(lodging.returnPoint.lat,lodging.returnPoint.lng):null;
 if(!start||lodging.returnPoint&&!end)return 'unconfirmed-stay';
 // Both endpoints must be in the catalog locality, including on a hotel change day.
 if([start,end].some(point=>point&&distanceKm(city,point)>PIP_LOCALITY_RADIUS_KM))return 'different-locality';
 return null;
}
export function draftBudgetPolicy(plan:SavedItinerary){
 const freeOnly=plan.budgetIntent==='free';
 const hasBudget=plan.budget>0||plan.budgetIntent==='zero';
 const envelope=hasBudget?buildBudgetAllocation(plan):null;
 const exhausted=(index:number)=>Boolean(envelope&&(envelope.categories[index].target<=envelope.categories[index].known||envelope.knownReserveShortfall>0));
 // A zero attraction allocation is a real constraint, but not a claim
 // that food or transport cost nothing. Unknown venue prices stay unknown.
 const freeSightsOnly=freeOnly||exhausted(3);
 const preferFree=hasBudget&&plan.budgetAllocation?.mode!=='comfort'||plan.budgetAllocation?.mode==='money-saver';
 return {freeSightsOnly,preferFree,freeEventsOnly:freeOnly||exhausted(4)};
}
export function fillTripDraft(plan:SavedItinerary,city:MapPoint&{country?:string},candidates:Candidate[],pace:TripPace,nightOut:boolean,fromIndex=0,fromDate='',showOpenSightSlots=false,preferences?:TripPreferences,weather?:TripWeatherByDate,lodgingAnchor?:(date:string)=>LodgingAnchor|null):TripDraftDay[]{
 preferences=preferences??plan.planningPreferences;
 const {freeSightsOnly,preferFree}=draftBudgetPolicy(plan);
 const localTags:Record<string,RegExp>={CN:/chinese|dalian|东北|中餐/i,AU:/australian/i,JP:/japanese|washoku/i,KR:/korean/i,IN:/indian/i,TH:/thai/i,VN:/vietnamese/i,MY:/malaysian|malay/i,SG:/singaporean|peranakan/i,NZ:/new zealand|kiwi/i,IT:/italian/i,FR:/french/i,MX:/mexican/i};
 const preferred=(p:Candidate)=>{
  const tags=[p.tag,p.name,p.cuisine].join(' ').replace(/[_-]/g,' ');
  if(p.kind==='food'){
   const choice=preferences?.food;
   return Boolean(choice&&choice!=='skip'&&(foodMatches[choice].test(tags)||(choice==='local'&&localTags[city.country||'']?.test(tags))));
  }
  return Boolean(preferences?.sight!=='skip'&&(preferences?.sightInterests??(preferences?.sight?[preferences.sight]:[])).some(choice=>sightMatches[choice].test(tags)));
 };
 const keys=new Set(plan.days.flatMap(day=>day.items.flatMap(s=>[placeKey(s.title),...(s.place?[placeKey(s.place.name),s.place.id]:[])])));
 const distinct=(c:Candidate)=>!keys.has(c.id)&&!keys.has(placeKey(c.name))&&!(c.wikidata&&keys.has(c.wikidata));
 const eligibleSights=(c:Candidate)=>c.kind==='sight'&&distinct(c)&&(!freeSightsOnly||c.admission==='free');
 // Preserve preference order but distinguish established highlights from generic nearby pins.
 // These source flags come from the existing Explore catalogue, not model guesses.
 const prominence=(p:Candidate)=>preferences?.visitExperience==='returning'?0:(p.highlight??0)*(preferences?.visitExperience==='first'?1.8:.65);
 const normalSlots=[breakfast,...(pace==='full'?[morningFull,morningExtra]:[morning]),lunch,...(pace==='full'?[afternoon,extra]:pace==='balanced'?[afternoon]:[]),dinner,...(nightOut?[night]:[])];
 const priorSightTags=new Set<string>();
 const mustDo=(p:Candidate)=>(plan.budgetScope?.mustDo??[]).some(name=>placeKey(name)===placeKey(p.name));
 const requested=(p:Candidate)=>p.favorite||mustDo(p);
 const verifiedCity=plan.destinationCity??('zone' in city&&'name' in city?city as EventCity:null);
 const unplacedReasons=new Map<string,string>();
 let room=MAX_TRIP_STOPS-plan.days.reduce((n,d)=>n+d.items.length,0);
 const draftDays:TripDraftDay[]=plan.days.flatMap((day,index)=>{
  const date=tripDate(plan.startDate,index);
  if(index<fromIndex||date<fromDate)return [];
  const lodging=lodgingAnchor?.(date);
  const localityIssue=pipLodgingLocalityIssue(city,lodging);
  if(localityIssue)return [{id:day.id,date,day:index+1,slots:[],localityIssue}];
  const pins=day.items.flatMap(item=>{const p=coordinate(item.place?.latitude,item.place?.longitude);return p&&distanceKm(city,p)<=PIP_LOCALITY_RADIUS_KM?[p]:[];});
  const confirmed=lodging&&!('unresolved' in lodging)?lodging:null;
  const start=coordinate(confirmed?.lat,confirmed?.lng),end=coordinate(confirmed?.returnPoint?.lat,confirmed?.returnPoint?.lng);
  const anchor=pins[0]??start??end??candidates.filter(eligibleSights).sort((a,b)=>
   Number(mustDo(b))-Number(mustDo(a))||Number(b.favorite)-Number(a.favorite)||Number(preferred(b))-Number(preferred(a))||
   (distanceKm(city,a.point)-prominence(a))-(distanceKm(city,b.point)-prominence(b)))[0]?.point??city;
  // Spatial ranking is only a shortlist heuristic, not a road distance or
  // travel-time estimate. Keep confirmed existing activities as the strongest
  // reference, with the morning weighted toward departure and evening toward
  // the return accommodation (including a different hotel on transfer days).
  const nearAnchor=(p:MapPoint)=>Math.min(distanceKm(anchor,p),...(start?[distanceKm(start,p)]:[]),...(end?[distanceKm(end,p)]:[]));
  const proximity=(p:MapPoint,minute:number)=>{
   const from=start??end,to=end??start;
   if(!from||!to)return distanceKm(anchor,p);
   const returning=Math.max(.15,Math.min(.85,(minute-480)/780));
   const lodgingDistance=distanceKm(from,p)*(1-returning)+distanceKm(to,p)*returning;
   return pins.length ? .7*distanceKm(anchor,p)+.3*lodgingDistance : lodgingDistance;
  };
  const suggestions:TripSlot[]=[];
  const arrival=plan.arrival?.date===date?plan.arrival:undefined;
  const arrivalAt=arrival?.time?dayTimeSlot(arrival.time)?.from:undefined;
  if(arrival&&!arrival.planThatDay)return [{id:day.id,date,day:index+1,slots:[]}];
  const risk=weather?.get(date);
  if(risk?.level==='severe')return [{id:day.id,date,day:index+1,slots:[]}];
  const normalOrArrival=arrivalAt===undefined?normalSlots:arrivalSlots(arrivalAt);
  const slots=risk?normalOrArrival.filter(slot=>slot.kind==='food'):normalOrArrival;
  // Share a short city catalog across the remaining days before adding extras.
  // Empty blocks remain open rather than repeating a place to fill the grid.
  const remaining=plan.days.slice(index).filter((d,offset)=>d.items.length<MAX_DAY_STOPS&&!pipLodgingLocalityIssue(city,lodgingAnchor?.(tripDate(plan.startDate,index+offset)))).length||1;
  const sightAllowance=Math.ceil(candidates.filter(eligibleSights).length/remaining);
  let namedSights=0,addedPlaces=0;
  let previousPoint:MapPoint|undefined;
  const sightTags=new Set<string>();
  // An undated stop may already occupy a free block. Leave space instead of assigning a time for it.
  const undated=day.items.filter(item=>!dayTimeSlot(item.time));
  let openActivities=Math.max(0,slots.filter(s=>s.kind!=='food').length-undated.filter(s=>!foodTag.test(s.category)).length);
  const unscheduledMeals=undated.filter(s=>foodTag.test(s.category)).length;
  const uncertainty=day.items.some(missingCommitmentInterval);
  if(uncertainty)return [{id:day.id,date,day:index+1,slots:[],notes:['An existing booking or event has no confirmed complete time. Confirm it before adding automatic visits; the saved itinerary is unchanged.']}];
  const occupied=day.items.flatMap(item=>{
   const time=dayTimeSlot(item.time);
   return time?[{time,isFood:foodTag.test(item.category)}]:[];
  });
  const spans:Occupied[]=day.items.flatMap(item=>occupiedActivity(item));
    for(const slot of slots){
   const target=dayTimeSlot(slot.time)!; // Every built-in slot is an exact clock time.
   if(slot.kind==='food'?preferences?.food==='skip':preferences?.sight==='skip')continue;
   const at=target.from;
   const overlaps=occupied.some(({time,isFood})=>{
    if(slotsOverlap(time,target))return true;
    if(Math.abs(time.from-at)<(slot.kind==='food'?50:75))return true;
    return time.from>=slot.period[0]&&time.from<slot.period[1]&&(slot.kind==='food'?isFood:!isFood);
   });
   if(overlaps||(slot.kind==='food'&&unscheduledMeals>0)||
    (slot.kind!=='food'&&openActivities<=0))continue;
   if(slot.kind!=='food')openActivities--;
   const nearby=room>0&&day.items.length+addedPlaces<MAX_DAY_STOPS?candidates.filter(c=>{
    if((freeSightsOnly&&c.kind==='sight'&&c.admission!=='free')||!distinct(c)||nearAnchor(c.point)>(pace==='relaxed'?4:6))return false;
    if(risk)return c.kind==='food'&&!!weeklyVisitHours(c.hours,date)?.length&&foodTag.test(c.tag+' '+c.name)&&!/outdoor|open.air|food.truck|kiosk|street.food|market/i.test(c.tag+' '+c.name);
    return true;
   }):[];
   const options=nearby.filter(c=>slot.kind==='food'?c.kind==='food'&&(!preferences?.food||!['vegetarian','vegan'].includes(preferences.food)||foodMatches[preferences.food as 'vegetarian'|'vegan'].test(c.cuisine||''))&&(slot.label!==breakfast.label||/cafe|café|coffee|bakery/i.test(c.tag+' '+c.name)):
    c.kind==='sight'&&namedSights<sightAllowance&&(slot.kind!=='evening'||/viewpoint|park|promenade|square|waterfront/i.test(c.tag+' '+c.name)));
   const feasible=new Map<string,{span:{from:number;until:number};info:TripSlotFeasibility}>();
   for(const candidate of options){
    const activity=sourceActivity(candidate),duration=visitDurationMinutes(activity),weekly=weeklyVisitHours(candidate.hours,date),long=isThemeParkVisit(activity);
    const checked=verifiedCity?cachedVisitHours(activity,verifiedCity,destinationLocalDate(verifiedCity.zone),date):undefined;
    const checkedOpen=checked&&dayTimeSlot(checked.opens)?.from,checkedClose=checked&&(checked.closes==='24:00'?1440:dayTimeSlot(checked.closes)?.from);
    const hours=checkedOpen!==undefined&&checkedClose!==undefined&&checkedOpen<checkedClose?[{from:checkedOpen,until:checkedClose}]:weekly;
    const window=visitPlanningWindow(activity);
    if(long){
     if(requested(candidate))unplacedReasons.set(candidate.id,'Allow a dedicated day of at least six hours. Confirm the venue hours and travel connections before scheduling this theme park.');
     continue;
    }
    const intervals=hours??(slot.kind==='evening'?[]:[{from:window.opens,until:window.closes}]);
    // Keep each ordinary visit within its own meal/visit block rather than
    // consuming a later meal; complete durations and neighboring travel gaps
    // are considered before a candidate can be ranked.
    const nextSlot=slots.find(s=>dayTimeSlot(s.time)!.from>at);
    const latest=nextSlot?dayTimeSlot(nextSlot.time)!.from:1439;
    let reason=hours?'No full visit fits the listed weekly opening interval and this day’s schedule.':'Opening hours are unverified; no full visit fits the conservative planning window and this day’s schedule.';
    for(const interval of intervals){
     const earliest=Math.max(at,interval.from),last=Math.min(at+60,latest-duration,interval.until-duration);
     for(let from=earliest;from<=last;from+=5){
      const until=from+duration;
      const fit=pipVisitFit(activity,{from,until},spans,verifiedCity,date,plan.transport??'');
      if(!fit.fits){reason=fit.reason;continue;}
      feasible.set(candidate.id,{span:{from,until},info:{durationMinutes:duration,duration:'estimate',hours:checked?'cached-checked':hours?'weekly-listed':'unverified',travelBefore:fit.travelBefore,warnings:[...(hours&&!checked?['Check holiday hours.']:[]),...(fit.uncheckedTravel&&!fit.travelBefore?['Outgoing connection needs route review.']:[])]}});break;
     }
     if(feasible.has(candidate.id))break;
    }
    if(!feasible.has(candidate.id)&&requested(candidate))unplacedReasons.set(candidate.id,reason+' Choose another day or confirm the missing information.');
   }
   const best=options.filter(candidate=>feasible.has(candidate.id)).sort((a,b)=>{
    const score=(p:Candidate)=>proximity(p.point,at)+(previousPoint ? (start||end ? .45 : .8)*distanceKm(previousPoint,p.point):0)+(p.kind==='sight'&&priorSightTags.has(p.tag) ? .25 : 0)-(p.favorite?1.25:0)-(p.kind==='sight'?prominence(p):0)-
     (p.kind==='food'&&(p.rating??0)>=4?1.5+(p.rating??0)-4:0)-
     (slot.label===breakfast.label&&/cafe|café|coffee|bakery/i.test(p.tag+' '+p.name)?1:0);
    return Number(mustDo(b))-Number(mustDo(a))||Number(requested(b))-Number(requested(a))||Number(preferred(b))-Number(preferred(a))||((preferFree&&a.kind==='sight'&&b.kind==='sight')?Number(b.admission==='free')-Number(a.admission==='free'):0)||score(a)-score(b);
   })[0];
   if(!best&&slot.kind==='sight'&&!showOpenSightSlots)continue;
   if(best){keys.add(best.id);keys.add(placeKey(best.name));if(best.wikidata)keys.add(best.wikidata);previousPoint=best.point;if(best.kind==='sight'){namedSights++;sightTags.add(best.tag);}}
   const picked=best?feasible.get(best.id):undefined;
   const placeholderActivity:ItineraryActivity={title:slot.label,category:slot.label,time:slot.time,estimate:null};
   const placeholderDuration=visitDurationMinutes(placeholderActivity);
   const placeholderSpan={from:at,until:at+placeholderDuration};
   const placeholderFit=pipVisitFit(placeholderActivity,placeholderSpan,spans,verifiedCity,date,plan.transport??'');
   const mealPlaceholder=!best&&placeholderFit.fits&&(!!risk||preferences?.food==='vegetarian'||preferences?.food==='vegan')&&slot.kind==='food'&&room>0&&day.items.length+addedPlaces<MAX_DAY_STOPS;
   if(best||mealPlaceholder){addedPlaces++;room--;}
   const chosenSpan=picked?.span??(mealPlaceholder?placeholderSpan:undefined);
   const feasibility=picked?.info??(mealPlaceholder?{durationMinutes:placeholderDuration,duration:'estimate' as const,hours:'unverified' as const,warnings:['Meal venue unselected; confirm hours and travel.']}:undefined);
   suggestions.push({id:day.id+':'+slot.time,dayId:day.id,label:slot.label,source:best?(best.source+(best.highlight&&best.kind==='sight'&&!best.favorite?' · destination highlight':'')+(best.rating&&best.rating>0&&best.rating<=5?' · '+best.rating+'/5':'')+(best.kind==='sight'&&best.admission==='free'&&best.favorite?' · saved as free; confirm admission':'')):mealPlaceholder?'No place chosen yet':'No place selected · add one later',
    ...(mealPlaceholder?{mealPlaceholder:true as const}:!best?{open:true as const}:{}),
    ...(feasibility?{feasibility}:{}),activity:{title:best?.name??(slot.kind==='food'?(mealPlaceholder?slot.label+(preferences?.food==='vegetarian'||preferences?.food==='vegan'?' · '+preferences.food+' place to choose':' · place to choose'):slot.label+' break'):slot.label+' free time'),time:chosenSpan?clock(chosenSpan.from)+'–'+clock(chosenSpan.until):slot.time,estimate:null,category:slot.kind==='food'?'Food':slot.kind==='evening'?'Evening':'Sightseeing',
     ...(best?{place:{id:best.id,name:best.name,latitude:best.point.lat,longitude:best.point.lng}}:{}),
     ...(best?.kind==='sight'&&best.admission==='free'&&!best.favorite?{priceEvidence:{kind:'listed-free-admission' as const,source:best.source,placeId:best.id}}:{})}});
   const added=suggestions.at(-1)!;if(!added.open&&chosenSpan)spans.push({activity:added.activity,...chosenSpan});
  }
  for(const tag of sightTags)priorSightTags.add(tag);
  return [{id:day.id,date,day:index+1,slots:suggestions}];
 });
 // Never silently lose a saved/explicitly requested place, especially a
 // theme park outside a small daytime slot. This is a review note, not a stop.
 const pending=candidates.filter(c=>preferences?.sight!=='skip'&&c.kind==='sight'&&requested(c)&&distinct(c)).map(c=>({title:c.name,reason:unplacedReasons.get(c.id)??(isThemeParkVisit(sourceActivity(c))?'Plan this theme park on a dedicated day; confirm the long visit and travel first.':'No compatible open slot was found. Review the location, hours, budget or another day.')}));
 // Explicit must-do requests can lack an identity in the current provider
 // results. Keep the request visible rather than guessing a matching pin.
 for(const title of plan.budgetScope?.mustDo??[]){
  const key=placeKey(title);
  if(key&&!keys.has(key)&&!pending.some(item=>placeKey(item.title)===key))
   pending.push({title,reason:candidates.some(candidate=>placeKey(candidate.name)===key)?
    'This requested visit could not be placed under the current preferences, budget or schedule. Choose a compatible day or add it yourself.':
    'No matching place was found in the current catalogue. Search for the exact place and add it manually; opening hours and location are not verified.'});
 }
 if(pending.length&&draftDays.length)draftDays[0].unplaced=pending;
 return draftDays;
}
export function applyTripFill(plan:SavedItinerary,snapshot:string,slots:TripSlot[]){
 if(fillSnapshot(plan)!==snapshot)throw Error('The trip changed. Make a new draft before adding any stops.');
 let days=plan.days;
 // Insert new timed stops before the next later timed stop; never reorder existing stops.
 for(const slot of slots.filter(slot=>!slot.open)){
  const day=days.find(candidate=>candidate.id===slot.dayId);
  const target=dayTimeSlot(slot.activity.time);
  if(!day||!target||day.items.some(item=>{
   const existing=dayTimeSlot(item.time);
   return existing&&slotsOverlap(existing,target);
  }))throw Error('A draft stop overlaps an existing time or cannot be verified. Make a new draft.');
  const evidence=slot.activity.priceEvidence;
  days=addTripStop(days,slot.dayId,{...slot.activity,...(evidence?{priceEvidence:{...evidence,recordedAt:new Date().toISOString()}}:{})});
  days=days.map(day=>{
   if(day.id!==slot.dayId)return day;
   const item=day.items.at(-1)!;
   const existing=day.items.slice(0,-1);
   const next=existing.findIndex(stop=>(dayTimeSlot(stop.time)?.from??-1)>target.from);
   return next<0?day:{...day,items:[...existing.slice(0,next),item,...existing.slice(next)]};
  });
 }
 assertScheduledEventChanges(plan,{...plan,days});
 assertArrivalChanges(plan,{...plan,days});
 for(const slot of slots.filter(slot=>!slot.open&&slot.feasibility)){const range=dayTimeSlot(slot.activity.time);if(!range||range.until-range.from!==slot.feasibility!.durationMinutes)throw Error('A suggested visit duration changed. Review the draft before adding it.');}
 const old=new Set(plan.days.flatMap(day=>day.items.map(item=>item.id)));
 for(const [index,day] of days.entries()){
  const additions=day.items.filter(item=>!old.has(item.id));
  if(!additions.length)continue;
  if(day.items.length>1&&day.items.some(missingCommitmentInterval))throw Error('A booking or event has no confirmed complete time. Review it before adding visits.');
  for(const item of additions){
   const span=pipVisitSpan(item);if(!span||span.until>1439)throw Error('A full visit does not fit the day. Review the draft.');
   const fit=pipVisitFit(item,span,day.items.filter(other=>other.id!==item.id).flatMap(other=>occupiedActivity(other)),plan.destinationCity??null,tripDate(plan.startDate,index),plan.transport??'');
   if(!fit.fits)throw Error(fit.reason+' Review the selected draft stops again.');
  }
 }
 return days;
}
