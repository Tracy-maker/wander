import {cityKey} from './cityPreferences.mjs';
import {distanceKm,fetchGlobalPlaceFeed,recentAttractionPlaces,type MappedPlace} from './discovery.ts';
import {localEventHours,type VerifiedSchedule} from './eventHours.ts';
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
type Place=Pick<MappedPlace,'id'|'name'|'latitude'|'longitude'>;
type Evidence={city:EventCity|null;forecast?:DecisionInput['forecast'];expenses?:readonly Expense[];favorites:SavedPlace[]};
type Venue={
 country:string;name:string;names:string[];point:{lat:number;lng:number};schedule:VerifiedSchedule;checkedUntil:string;
};
type Source={title:string;url:string};
type Proof={plan:string;localToday:string;dayId:string;replacementPositions:Map<string,number>;items:string;sources:Source[]};
const certified=new WeakMap<object,Proof>();
const dayMs=86400000;
const usableMapped=(place:MappedPlace)=>!place.dissolved&&place.admission!=='paid';
const source=(zone:string,sourceUrl:string):VerifiedSchedule=>({
 kind:'recurring',zone,sourceUrl,checkedOn:'2026-12-19',from:'2026-12-20',to:'2027-01-02',
 hours:[{days:[0,1,2,3,4,5,6],opens:'10:00',closes:'17:00'}],exceptions:{'2026-12-25':null},
});
// Evidence-only, not a replacement discovery catalogue. General admission,
// indoor galleries only; no special shows, tours or rooftop access.
const venues:readonly Venue[]=[
 {country:'AU',name:'NGV International',names:['ngv international','national gallery of victoria','national gallery of victoria international'],
  point:{lat:-37.82261,lng:144.96927},schedule:source('Australia/Melbourne','https://www.ngv.vic.gov.au/plan-your-visit/'),checkedUntil:'2027-01-01'},
 {country:'AU',name:'Art Gallery of Western Australia',names:['art gallery of western australia','the art gallery of western australia','agwa'],
  point:{lat:-31.950588,lng:115.860943},schedule:source('Australia/Perth','https://artgallery.wa.gov.au/plan-your-visit/'),checkedUntil:'2027-01-01'},
];
const normalized=(text:string)=>text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ')??'';
const matching=(venue:Venue,place:{name:string;latitude?:number|null;longitude?:number|null})=>
 venue.names.includes(normalized(place.name))&&distanceKm(venue.point,place)<=.16;
const fetchAttractions=async(city:EventCity,signal:AbortSignal):Promise<Place[]>=>{
 const feed=await fetchGlobalPlaceFeed('attractions',city,'',signal,5,city.name);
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
 const baseline=proposeRain(plan,life,c,{cityKey:cityKey(city)??undefined,forecast,expenses});
 if(baseline.status!=='ready'||!city||plan.accommodation.trim()||
  (plan.transport.trim()&&!/^(?:walk(?:ing)?|on foot)$/i.test(plan.transport.trim())))return baseline;
 const index=plan.days.findIndex(day=>day.id===c.dayId);
 const date=tripDate(plan.startDate,index);
 const original=plan.days[index].items;
 const available=venues.filter(v=>v.country===city.country&&v.schedule.zone===city.zone&&
  distanceKm(city,{latitude:v.point.lat,longitude:v.point.lng})<=25&&c.localToday>=v.schedule.checkedOn&&
  c.localToday<=v.checkedUntil&&date<=v.checkedUntil&&Date.parse(date)-Date.parse(c.localToday)<=14*dayMs&&
  localEventHours(v.schedule,date)&&!plan.days.some(day=>day.items.some(item=>
   Boolean(item.place&&matching(v,item.place))||v.names.includes(normalized(item.title)))));
 if(!available.length)return baseline;
 const alreadyKept=new Set(baseline.items.map(i=>i.id));
 const targets=original.flatMap((item,index)=>!alreadyKept.has(item.id)&&c.movableIds.includes(item.id)?[{item,index}]:[]);
 if(!targets.length)return baseline;
 const favoritesHere=destinationSavedPlaces(city,favorites).filter(p=>p.kind==='attraction'&&p.admission!=='paid');
 const cached=recentAttractionPlaces(city,city.name).filter(usableMapped);
 const official=officialNearbyAttractions(city,10).filter(p=>p.admission!=='paid');
 let remote:Place[]=[];
 // Use Favorites, recently opened Explore results or the existing official
 // fallback first. At most one fresh catalogue request, only if justified.
 if(!available.every(v=>[...favoritesHere,...cached,...official].some(p=>matching(v,p)))){
  try{remote=await findAttractions(city,AbortSignal.any([signal,AbortSignal.timeout(6500)]));}
  catch(error){if(signal.aborted)throw error;}
 }
 const fit: {item:EditableActivity;originalIndex:number;venue:Venue;metres:number;favorite:boolean}[]=[];
 const memo=new Map<string,Awaited<ReturnType<WalkLookup>>>();
 let distinct=0;
 const leg=async(a:WalkPoint,b:WalkPoint,gap:number)=>{
  if(gap<1||same(a,b)||distanceKm({lat:a[0],lng:a[1]},{latitude:b[0],longitude:b[1]})>2)return null;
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
 for(const venue of available){
  const owned=favoritesHere.find(p=>matching(venue,p));
  const found=owned??cached.find(p=>matching(venue,p))??official.find(p=>matching(venue,p))??remote.find(p=>matching(venue,p));
  if(!found)continue;
  const point=coordinate(found.latitude,found.longitude);
  if(!point)continue;
  const position:WalkPoint=[point.lat,point.lng];
  const hours=localEventHours(venue.schedule,date)!;
  const open=dayTimeSlot(hours.opens)!.from,close=dayTimeSlot(hours.closes)!.from;
  for(const {item,index:positionInDay} of targets){
   const visit=slot(item);
   if(!visit||visit.until-visit.from<30||visit.from<open||visit.until>close)continue;
   const previous=original.slice(0,positionInDay).reverse().find(item=>alreadyKept.has(item.id));
   const next=original.slice(positionInDay+1).find(item=>alreadyKept.has(item.id));
   // A venue with no provable neighboring walk is not a verified replacement.
   if(!previous&&!next)continue;
   const a=pin(previous),b=pin(next),previousTime=slot(previous),nextTime=slot(next);
   if((previous&&(!a||!previousTime))||(next&&(!b||!nextTime)))continue;
   // Without a saved origin/arrival pin, retain a loose baseline rather than
   // add a replacement as the first visit on the arrival day.
   if(!previous&&plan.arrival?.date===date)continue;
   const incoming=a&&previousTime?await leg(a,position,visit.from-previousTime.until):null;
   if(a&&!incoming)continue;
   const outgoing=b&&nextTime?await leg(position,b,nextTime.from-visit.until):null;
   if(b&&!outgoing)continue;
   const id=newItineraryItemId();
   // Emit the same shape/order as validateEditableItinerary, so Undo's
   // persisted-day fingerprint remains identical after the storage round-trip.
   fit.push({item:{id,place:{id:found.id.slice(0,300),name:venue.name,latitude:point.lat,longitude:point.lng},
    title:venue.name,time:item.time,category:'Indoor',estimate:0},
    originalIndex:positionInDay,venue,metres:(incoming?.metres??0)+(outgoing?.metres??0),favorite:!!owned});
  }
 }
 signal.throwIfAborted();
 const selected=fit.sort((a,b)=>Number(b.favorite)-Number(a.favorite)||a.metres-b.metres||a.originalIndex-b.originalIndex)[0];
 if(!selected)return baseline;
 const items=original.flatMap((item,index)=>index===selected.originalIndex?[selected.item]:alreadyKept.has(item.id)?[item]:[]);
 const gap=targets.length>1;
 const result:WhatIfStopProposal={status:'ready',items,
  summary:`Swap ${original[selected.originalIndex].title} for ${selected.item.title}.`,
  details:[...(baseline.details??[]).slice(0,-1),'General admission is free. This uses the saved visit time and verified walking transfers.',
   ...(gap?['Other outdoor time stays open. One replacement is checked per comparison.']:[])]};
 certified.set(result,{plan:JSON.stringify(plan),localToday:c.localToday,dayId:c.dayId,items:JSON.stringify(items),
  replacementPositions:new Map([[selected.item.id,selected.originalIndex]]),
  sources:[{title:selected.item.title+' · opening hours and free entry',url:selected.venue.schedule.sourceUrl}]});
 return result;
}
