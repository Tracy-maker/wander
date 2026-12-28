import {isUnpinnedMealSlot,minutesOutsideMeals} from './whatIfMealWindows.ts';
import legacyReviews from '../data/reviewed-indoor-visits.json' with {type:'json'};
import {recentMappedRainHours} from './rainVisitEvidence.ts';
import {cityKey} from './cityPreferences.mjs';
import {distanceKm,fetchGlobalPlaceFeed,recentAttractionPlaces,type MappedPlace} from './discovery.ts';
import {localEventHours,verifiedSchedule,type OpeningHours} from './eventHours.ts';
import type {EventCity} from './eventCities.mjs';
import {destinationSavedPlaces} from './itineraryDestination.ts';
import {coordinate} from './mapData.mjs';
import {officialNearbyAttractions} from './officialNearbyAttractions.ts';
import {newItineraryItemId,tripDate,type EditableActivity,type SavedItinerary} from './pipItinerary.ts';
import {dayTimeSlot} from './tripClockTime.ts';
import type {DecisionInput} from './tripDecisions.ts';
import type {TripLifecycle} from './tripLifecycle.ts';
import type {Expense,SavedPlace} from './tripPlan.mjs';
import {walkingReferenceTime} from './walkingNetworkEvidence.ts';
import type {WalkLookup,WalkPoint} from './walkLessSimulation.ts';
import {proposeRain,type WhatIfStopProposal} from './whatIfStops.ts';
import type {SimulationContext} from './whatIfSimulation.ts';

type Life=Pick<TripLifecycle,'stage'|'visits'|'reviewedDates'>;
type Place=Pick<MappedPlace,'id'|'name'|'latitude'|'longitude'|'rainVisit'|'dissolved'|'admission'|'historical'>;
type Evidence={city:EventCity|null;forecast?:DecisionInput['forecast'];expenses?:readonly Expense[];favorites:SavedPlace[];outdoorId?:string;affectedIds?:readonly string[];conditionLabel?:string};
type Venue={place:Place;name:string;hours:OpeningHours;url:string;favorite:boolean;mapped:boolean};
type Source={title:string;url:string};
type Proof={plan:string;localToday:string;dayId:string;replacementPositions:Map<string,number>;items:string;sources:Source[]};
const certified=new WeakMap<object,Proof>();
const dayMs=86400000;
const usableMapped=(place:MappedPlace)=>!place.dissolved&&place.admission!=='paid';
const normalized=(text:string)=>text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ')??'';
const matches=(place:Place,other:{id?:string;name:string;latitude?:number|null;longitude?:number|null})=>{
 const d=distanceKm({lat:place.latitude,lng:place.longitude},other);
 return d<=.16&&(other.id===place.id||other.id===place.rainVisit?.entity||normalized(other.name)===normalized(place.name));
};
const minute=(value:string)=>value==='24:00'?1440:dayTimeSlot(value)?.from;
const fetchAttractions=async(city:EventCity,signal:AbortSignal):Promise<Place[]>=>{
 const feed=await fetchGlobalPlaceFeed('attractions',city,'',signal,5,city.name,'culture');
 return feed.stale?[]:feed.places.filter(usableMapped);
};
const slot=(item:EditableActivity|undefined)=>dayTimeSlot(item?.time??'');
const pin=(item:EditableActivity|undefined):WalkPoint|null=>{
 const point=coordinate(item?.place?.latitude,item?.place?.longitude);
 return point?[point.lat,point.lng]:null;
};
const same=(a:WalkPoint,b:WalkPoint)=>a[0]===b[0]&&a[1]===b[1];

export function checkedRainReplacement(proposal:object,plan:SavedItinerary,c:SimulationContext,items:EditableActivity[]){
 const proof=certified.get(proposal);
 return proof&&proof.plan===JSON.stringify(plan)&&proof.dayId===c.dayId&&proof.localToday===c.localToday&&
  proof.items===JSON.stringify(items)?proof.replacementPositions:undefined;
}
export const rainReplacementSources=(proposal:object):readonly Source[]=>certified.get(proposal)?.sources??[];

export async function proposeVerifiedRain(plan:SavedItinerary,life:Life,c:SimulationContext,evidence:Evidence,
 lookup:WalkLookup,signal:AbortSignal,findAttractions=fetchAttractions):Promise<WhatIfStopProposal>{
 const {city,forecast,expenses,favorites}=evidence;
 const baseline=proposeRain(plan,life,c,{cityKey:cityKey(city)??undefined,forecast,expenses,outdoorId:evidence.outdoorId,affectedIds:evidence.affectedIds,conditionLabel:evidence.conditionLabel});
 if(baseline.status!=='ready'||!city||c.stay?.uncertain||plan.accommodation?.trim()&&!c.stay?.structured||
  (plan.transport?.trim()&&!/^(?:walk(?:ing)?|on foot)$/i.test(plan.transport.trim())))return baseline;
 const index=plan.days.findIndex(day=>day.id===c.dayId);
 const date=tripDate(plan.startDate,index);
 const original=plan.days[index].items;
 const alreadyKept=new Set(baseline.items.map(i=>i.id));
 const targets=original.flatMap((item,index)=>!alreadyKept.has(item.id)&&c.movableIds.includes(item.id)?[{item,index}]:[]);
 if(!targets.length||date<c.localToday||Date.parse(date)-Date.parse(c.localToday)>14*dayMs)return baseline;
 const favoritesHere=destinationSavedPlaces(city,favorites).filter(p=>p.kind==='attraction');
 const cached=recentAttractionPlaces(city,city.name).filter(usableMapped);
 const official=officialNearbyAttractions(city,10).filter(p=>p.admission!=='paid');
 const alreadyPlanned=(p:Place,names:string[]=[normalized(p.name)])=>plan.days.some(day=>day.items.some(item=>
  names.includes(normalized(item.title))||item.place&&matches(p,item.place)));
 const newVenues=(places:Place[]):Venue[]=>{
  const venues:Venue[]=[];
  for(const place of places.slice(0,120)){
   if(!place.name.trim()||place.dissolved||place.historical||place.admission!=='free'||
    distanceKm(city,place)>25||!place.rainVisit||
    distanceKm({lat:place.latitude,lng:place.longitude},place.rainVisit)>.08||alreadyPlanned(place)||venues.some(v=>matches(v.place,place)))continue;
   const favorite=favoritesHere.find(other=>matches(place,other));
   if(favorite?.admission==='paid')continue;
   const evidence=recentMappedRainHours(place.rainVisit,city,c.localToday,date);
   if(evidence)venues.push({place,name:place.name,...evidence,favorite:!!favorite,mapped:true});
  }
  return venues;
 };
 const legacyVenues=(remote:Place[]):Venue[]=>legacyReviews.entries.flatMap(v=>{
  const schedule=verifiedSchedule(v.schedule);
  if(!schedule||v.country!==city.country||schedule.zone!==city.zone||c.localToday<schedule.checkedOn||
   c.localToday>schedule.to||distanceKm(city,{latitude:v.point.lat,longitude:v.point.lng})>25)return [];
  const hours=localEventHours(schedule,date);
  if(!hours)return [];
  const byName=(p:{name:string;latitude?:number|null;longitude?:number|null})=>v.names.includes(normalized(p.name))&&distanceKm(v.point,p)<=.16;
  const owned=favoritesHere.find(byName);
  const matching=[...cached,...remote,...official].filter(byName);
  if(owned?.admission==='paid'||matching.some(p=>p.admission==='paid'))return [];
  const found=owned?.latitude!=null&&owned.longitude!=null
   ?{...owned,latitude:owned.latitude,longitude:owned.longitude}:matching[0];
  if(!found||alreadyPlanned(found,v.names))return [];
  return [{place:found,name:v.name,hours,url:schedule.sourceUrl,favorite:!!owned,mapped:false}];
 });
 const fit: {item:EditableActivity;originalIndex:number;venue:Venue;metres:number;favorite:boolean}[]=[];
 const memo=new Map<string,Awaited<ReturnType<WalkLookup>>>();
 let distinct=0;
 const leg=async(a:WalkPoint,b:WalkPoint,gap:number)=>{
  if(gap>=0&&same(a,b))return {metres:0,seconds:0,source:'co-located'};
  if(gap<1||distanceKm({lat:a[0],lng:a[1]},{latitude:b[0],longitude:b[1]})>2)return null;
  const key=JSON.stringify([a,b]);
  if(!memo.has(key)){
   if(++distinct>6)return null;
   signal.throwIfAborted();
   try{memo.set(key,await lookup({origin:a,destination:b,date,time:walkingReferenceTime},signal));}
   catch(error){if(signal.aborted)throw error;memo.set(key,null);}
  }
  const result=memo.get(key);
  return result&&result.source.trim()&&Number.isFinite(result.metres)&&result.metres>0&&result.metres<=2000&&
   Number.isFinite(result.seconds)&&result.seconds>0&&Math.ceil(result.seconds/60)<=gap?result:null;
 };
 const evaluated:Place[]=[];
 const evaluate=async(available:Venue[])=>{
 // Favorites first, otherwise favor the places closest to a currently affected
 // stop. Road distance, never straight-line distance, chooses among valid fits.
 const distanceToTarget=(p:Place)=>Math.min(...targets.map(({item})=>{
  const point=pin(item);
  return point?distanceKm({lat:point[0],lng:point[1]},p):Infinity;
 }));
 const hotel=c.stay?.start??c.stay?.return;
 const nearHotel=(p:Place)=>hotel?distanceKm({lat:hotel.point[0],lng:hotel.point[1]},p):0;
 for(const venue of available.sort((a,b)=>Number(b.favorite)-Number(a.favorite)||nearHotel(a.place)-nearHotel(b.place)||distanceToTarget(a.place)-distanceToTarget(b.place)).slice(0,8)){
  const found=venue.place;
  if(evaluated.some(other=>matches(found,other)))continue;
  evaluated.push(found);
  const point=coordinate(found.latitude,found.longitude);
  const open=minute(venue.hours.opens),close=minute(venue.hours.closes);
  if(!point||open===undefined||close===undefined)continue;
  const position:WalkPoint=[point.lat,point.lng];
  for(const {item,index:positionInDay} of targets){
   const visit=slot(item);
   if(!visit||visit.until-visit.from<30||visit.from<open||visit.until>close)continue;
   const previous=original.slice(0,positionInDay).reverse().find(item=>alreadyKept.has(item.id)&&!isUnpinnedMealSlot(item));
   const next=original.slice(positionInDay+1).find(item=>alreadyKept.has(item.id)&&!isUnpinnedMealSlot(item));
   // A venue with no provable neighboring walk is not a verified replacement.
   const startHotel=!previous?c.stay?.start:undefined, endHotel=!next?c.stay?.return:undefined;
   if(!previous&&!next&&!startHotel&&!endHotel)continue;
   const a=pin(previous)??startHotel?.point,b=pin(next)??endHotel?.point,
    previousTime=slot(previous)??(startHotel?{from:0,until:0}:null),nextTime=slot(next)??(endHotel?{from:1439,until:1439}:null);
   if((previous&&(!a||!previousTime))||(next&&(!b||!nextTime)))continue;
   // For an active day, do not guess the user's current location. Require a
   // saved previous anchor and reserve its incoming transfer from now.
   const localMinute=(c as SimulationContext&{localMinute?:number}).localMinute;
   const active=date===c.localToday;
   if(!previous&&(!startHotel&&(active||plan.arrival?.date===date)))continue;
   const from=Math.max(previousTime?.until??0,active?localMinute??1440:0);
   const incoming=a&&previousTime?await leg(a,position,minutesOutsideMeals(original.slice(previous?original.indexOf(previous)+1:0,positionInDay),from,visit.from)??0):null;
   if(a&&!incoming)continue;
   const outgoing=b&&nextTime?await leg(position,b,minutesOutsideMeals(original.slice(positionInDay+1,next?original.indexOf(next):original.length),visit.until,nextTime.from)??0):null;
   if(b&&!outgoing)continue;
   const id=newItineraryItemId();
   // Same shape/order as persisted EditableActivity for exact Undo.
   fit.push({item:{id,place:{id:found.id.slice(0,300),name:venue.name,latitude:point.lat,longitude:point.lng},
    title:venue.name,time:item.time,category:'Indoor',estimate:0},
    originalIndex:positionInDay,venue,metres:(incoming?.metres??0)+(outgoing?.metres??0),favorite:venue.favorite});
  }
 }
 };
 await evaluate([...newVenues(cached),...legacyVenues([])]);
 if(!fit.length&&distinct<6){
  let remote:Place[]=[];
  try{remote=await findAttractions(city,AbortSignal.any([signal,AbortSignal.timeout(6500)]));}
  catch(error){if(signal.aborted)throw error;}
  await evaluate([...newVenues(remote),...legacyVenues(remote)]);
 }
 signal.throwIfAborted();
 const selected=fit.sort((a,b)=>Number(b.favorite)-Number(a.favorite)||a.metres-b.metres||a.originalIndex-b.originalIndex)[0];
 if(!selected)return baseline;
 const items=original.flatMap((item,index)=>index===selected.originalIndex?[selected.item]:alreadyKept.has(item.id)?[item]:[]);
 const gap=targets.length>1;
 const result:WhatIfStopProposal={status:'ready',items,
  summary:`Swap ${original[selected.originalIndex].title} for ${selected.item.title}.`,
  details:[...(baseline.details??[]).slice(0,-1),selected.venue.mapped?'Mapped hours and free entry fit the visit. Check before you go. Walking transfers were checked.':'General admission is free. This uses the saved visit time and verified walking transfers.',
   ...(gap?['Other outdoor time stays open. One replacement is checked per comparison.']:[])]};
 certified.set(result,{plan:JSON.stringify(plan),localToday:c.localToday,dayId:c.dayId,items:JSON.stringify(items),
  replacementPositions:new Map([[selected.item.id,selected.originalIndex]]),
  sources:[{title:selected.item.title+' · opening hours and free entry',url:selected.venue.url}]});
 return result;
}
