import {distanceKm} from './discovery.mjs';
import {coordinate} from './mapData.mjs';
import {MAX_DAY_STOPS,MAX_TRIP_STOPS,tripDate} from './pipItinerary.mjs';
import {addTripStop,dayTimeSlot,slotsOverlap} from './itineraryEditor.mjs';
import type {ItineraryActivity,SavedItinerary} from './pipItinerary.mjs';
import type {MapPoint,MappedPlace} from './discovery.mjs';
import type {SavedPlace} from './tripPlan.mjs';

export const paces={relaxed:'Relaxed',balanced:'Balanced',full:'Full day'} as const;
export type TripPace=keyof typeof paces;
type Slot={time:string;label:string;kind:'food'|'sight'|'evening';period:[number,number]};
const breakfast:Slot={time:'09:00',label:'Breakfast',kind:'food',period:[360,660]};
const lunch:Slot={time:'12:30',label:'Lunch',kind:'food',period:[660,900]};
const dinner:Slot={time:'18:30',label:'Dinner',kind:'food',period:[1020,1260]};
const morning:Slot={time:'10:30',label:'Morning',kind:'sight',period:[480,720]};
const morningFull:Slot={...morning,time:'10:00'};
const morningExtra:Slot={time:'11:30',label:'Late morning',kind:'sight',period:[675,750]};
const afternoon:Slot={time:'14:30',label:'Afternoon',kind:'sight',period:[720,945]};
const extra:Slot={time:'16:30',label:'Late afternoon',kind:'sight',period:[945,1080]};
const night:Slot={time:'20:30',label:'Evening (optional)',kind:'evening',period:[1200,1440]};
type Candidate={id:string;name:string;point:MapPoint;kind:'food'|'sight';tag:string;source:string;favorite:boolean;rating?:number;admission?:string;wikidata?:string};
export type TripSlot={id:string;dayId:string;label:string;source:string;activity:ItineraryActivity};
export type TripDraftDay={id:string;date:string;day:number;slots:TripSlot[]};
export const fillSnapshot=(plan:SavedItinerary)=>JSON.stringify([plan.id,plan.destination,plan.startDate,plan.budgetIntent,plan.days]);
const placeKey=(name:string)=>name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const foodTag=/restaurant|food|cafe|café|coffee|bakery|diner/i;
export function tripCandidates(city:MapPoint,favorites:SavedPlace[],sights:MappedPlace[],food:MappedPlace[]):Candidate[]{
 const candidate=(id:string,name:string,lat:unknown,lng:unknown,kind:Candidate['kind'],tag:string,source:string,favorite:boolean,wikidata?:string,rating?:number,admission?:string):Candidate[]=>{
  const point=coordinate(lat,lng);
  return point&&name.trim()&&source.trim()&&distanceKm(city,point)<=12?[{id,name,point,kind,tag,source,favorite,wikidata,rating,admission}]:[];
 };
 const input=[
  ...favorites.filter(p=>p.kind!=='event').flatMap(p=>candidate(p.id,p.name,p.latitude,p.longitude,p.kind==='food'?'food':'sight',p.kind,'Your favorites',true,undefined,undefined,p.admission)),
  ...sights.filter(p=>!p.dissolved&&!p.historical).flatMap(p=>candidate(p.id,p.name,p.latitude,p.longitude,'sight',p.kind||'',p.source||'',false,p.wikidata,p.rating??undefined,p.admission)),
  ...food.flatMap(p=>candidate(p.id,p.name,p.latitude,p.longitude,'food',p.kind||'',p.source||'',false,p.wikidata,p.rating??undefined,p.admission)),
 ];
 const picked:Candidate[]=[];
 for(const c of input)if(!picked.some(p=>p.id===c.id||(p.wikidata&&p.wikidata===c.wikidata)||(placeKey(p.name)===placeKey(c.name)&&distanceKm(p.point,c.point)<=.25)))picked.push(c);
 return picked;
}
export function fillTripDraft(plan:SavedItinerary,city:MapPoint,candidates:Candidate[],pace:TripPace,nightOut:boolean,fromIndex=0,fromDate=''):TripDraftDay[]{
 const freeOnly=plan.budgetIntent==='free';
 const keys=new Set(plan.days.flatMap(day=>day.items.flatMap(s=>[placeKey(s.title),...(s.place?[placeKey(s.place.name),s.place.id]:[])])));
 const distinct=(c:Candidate)=>!keys.has(c.id)&&!keys.has(placeKey(c.name))&&!(c.wikidata&&keys.has(c.wikidata));
 const eligibleSights=(c:Candidate)=>c.kind==='sight'&&distinct(c)&&(!freeOnly||c.admission==='free');
 const slots=[breakfast,...(pace==='full'?[morningFull,morningExtra]:[morning]),lunch,...(pace!=='relaxed'?[afternoon,extra]:[]),dinner,...(nightOut?[night]:[])];
 let room=MAX_TRIP_STOPS-plan.days.reduce((n,d)=>n+d.items.length,0);
 return plan.days.flatMap((day,index)=>{
  const date=tripDate(plan.startDate,index);
  if(index<fromIndex||date<fromDate)return [];
  const pins=day.items.flatMap(item=>{const p=coordinate(item.place?.latitude,item.place?.longitude);return p&&distanceKm(city,p)<=12?[p]:[];});
  const anchor=pins[0]??candidates.filter(eligibleSights).sort((a,b)=>Number(b.favorite)-Number(a.favorite)||distanceKm(city,a.point)-distanceKm(city,b.point))[0]?.point??city;
  const suggestions:TripSlot[]=[];
  // Share a short city catalog across the remaining days before adding extras.
  // Empty blocks remain open rather than repeating a place to fill the grid.
  const remaining=plan.days.slice(index).filter(d=>d.items.length<MAX_DAY_STOPS).length||1;
  const sightAllowance=Math.ceil(candidates.filter(eligibleSights).length/remaining);
  let namedSights=0;
  // An undated stop may already occupy a free block. Leave space instead of assigning a time for it.
  const undated=day.items.filter(item=>!dayTimeSlot(item.time));
  let openActivities=Math.max(0,slots.filter(s=>s.kind!=='food').length-undated.filter(s=>!foodTag.test(s.category)).length);
  const unscheduledMeals=undated.filter(s=>foodTag.test(s.category)).length;
  const occupied=day.items.flatMap(item=>{
   const time=dayTimeSlot(item.time);
   return time?[{time,isFood:foodTag.test(item.category)}]:[];
  });
  for(const slot of slots){
   const target=dayTimeSlot(slot.time)!; // Every built-in slot is an exact clock time.
   const at=target.from;
   const overlaps=occupied.some(({time,isFood})=>{
    if(slotsOverlap(time,target))return true;
    if(Math.abs(time.from-at)<(slot.kind==='food'?50:75))return true;
    return time.from>=slot.period[0]&&time.from<slot.period[1]&&(slot.kind==='food'?isFood:!isFood);
   });
   if(overlaps||(slot.kind==='food'&&unscheduledMeals>0)||room<=0||day.items.length+suggestions.length>=MAX_DAY_STOPS||
    (slot.kind!=='food'&&openActivities<=0))continue;
   const nearby=candidates.filter(c=>(!freeOnly||c.kind==='sight'&&c.admission==='free')&&distinct(c)&&distanceKm(anchor,c.point)<= (pace==='relaxed'?4:6));
   const options=nearby.filter(c=>slot.kind==='food'?c.kind==='food'&&(slot!==breakfast||/cafe|café|coffee|bakery/i.test(c.tag+' '+c.name)):
    c.kind==='sight'&&namedSights<sightAllowance&&(slot.kind!=='evening'||/viewpoint|park|promenade|square|waterfront/i.test(c.tag+' '+c.name)));
   const best=options.sort((a,b)=>{
    const score=(p:Candidate)=>distanceKm(anchor,p.point)-(p.favorite?1.25:0)-
     (p.kind==='food'&&(p.rating??0)>=4?1.5+(p.rating??0)-4:0)-
     (slot===breakfast&&/cafe|café|coffee|bakery/i.test(p.tag+' '+p.name)?1:0);
    return score(a)-score(b);
   })[0];
   if(!best&&slot.kind==='sight')continue;
   if(best){keys.add(best.id);keys.add(placeKey(best.name));if(best.wikidata)keys.add(best.wikidata);if(best.kind==='sight')namedSights++;}
   if(slot.kind!=='food')openActivities--;
   suggestions.push({id:day.id+':'+slot.time,dayId:day.id,label:slot.label,source:best?(best.source+(best.rating&&best.rating>0&&best.rating<=5?' · '+best.rating+'/5':'')):'Open time · choose your own place',
    activity:{title:best?.name??(slot.kind==='food'?slot.label+' break':'Evening free time'),time:slot.time,estimate:null,category:slot.kind==='food'?'Food':slot.kind==='evening'?'Evening':'Sightseeing',
     ...(best?{place:{id:best.id,name:best.name,latitude:best.point.lat,longitude:best.point.lng}}:{})}});
   room--;
  }
  return [{id:day.id,date,day:index+1,slots:suggestions}];
 });
}
export function applyTripFill(plan:SavedItinerary,snapshot:string,slots:TripSlot[]){
 if(fillSnapshot(plan)!==snapshot)throw Error('The trip changed. Make a new draft before adding any stops.');
 let days=plan.days;
 // Insert new timed stops before the next later timed stop; never reorder existing stops.
 for(const slot of slots){
  const day=days.find(candidate=>candidate.id===slot.dayId);
  const target=dayTimeSlot(slot.activity.time);
  if(!day||!target||day.items.some(item=>{
   const existing=dayTimeSlot(item.time);
   return existing&&slotsOverlap(existing,target);
  }))throw Error('A draft stop overlaps an existing time or cannot be verified. Make a new draft.');
  days=addTripStop(days,slot.dayId,slot.activity);
  days=days.map(day=>{
   if(day.id!==slot.dayId)return day;
   const item=day.items.at(-1)!;
   const existing=day.items.slice(0,-1);
   const next=existing.findIndex(stop=>(dayTimeSlot(stop.time)?.from??-1)>target.from);
   return next<0?day:{...day,items:[...existing.slice(0,next),item,...existing.slice(next)]};
  });
 }
 return days;
}
