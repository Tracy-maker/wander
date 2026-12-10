import {coordinate} from './mapData.mjs';
export const itineraryKey='wander.pip.itineraries.v1';
export const itinerariesChanged='wander:itineraries-changed';
function confirmedPlace(raw) {
 const q=coordinate(raw?.latitude,raw?.longitude);
 if(!q||typeof raw.id!=='string'||!raw.id||typeof raw.name!=='string'||!raw.name.trim())return undefined;
 return {id:raw.id.slice(0,300),name:raw.name.trim().slice(0,180),latitude:q.lat,longitude:q.lng};
}
export function validateItinerary(p,{allowConfirmedPlaces=false}={}){
 if(!p||typeof p.destination!=='string'||!p.destination.trim()||!Number.isFinite(p.budget)||p.budget<=0||! /^[A-Z]{3}$/.test(p.currency)||!Array.isArray(p.days)||p.days.length<1||p.days.length>14)throw Error('Invalid itinerary');
 const days=p.days.map((d,i)=>{if(!Array.isArray(d?.items)||!d.items.length||d.items.length>12)throw Error('Invalid day');return {day:i+1,items:d.items.map(a=>{if(typeof a?.title!=='string'||!a.title.trim()||typeof a.time!=='string')throw Error('Invalid activity');const place=allowConfirmedPlaces?confirmedPlace(a.place):undefined;return {...(place?{place}:{}),title:a.title.slice(0,180),time:a.time.slice(0,30),category:String(a.category||'Activity').slice(0,40),estimate:typeof a.estimate==='number'&&Number.isFinite(a.estimate)&&a.estimate>=0?a.estimate:null};})};});
 return {...(p.source==='manual'?{source:'manual'}:{}),destination:p.destination.slice(0,120),name:String(p.name||p.destination+' adventure').slice(0,100),startDate:validDate(p.startDate)?p.startDate:localDate(),accommodation:String(p.accommodation||'').slice(0,200),transport:String(p.transport||'').slice(0,100),conversation:Array.isArray(p.conversation)?p.conversation.slice(-20).filter(m=>m&&typeof m.text==='string').map(m=>({role:m.role==='Pip'?'Pip':'You',text:String(m.text||'').slice(0,3000)})):[],currency:p.currency,budget:p.budget,days};
}
export function readItineraries(storage){
 try{
  const rows=JSON.parse((storage??window.localStorage).getItem(itineraryKey)||'[]');
  if(!Array.isArray(rows))return [];
  const seen=new Set(),plans=[];
  for(const row of rows){
   if(typeof row?.id!=='string'||!row.id.trim()||row.id==='preview'||seen.has(row.id))continue;
   try{plans.push({...validateItinerary(row,{allowConfirmedPlaces:true}),id:row.id,createdAt:row.createdAt});seen.add(row.id);}catch{/* A broken record must not hide the other trips. */}
  }
  return plans;
 }catch{return [];}
}
function writeItineraries(storage,plans){
 storage.setItem(itineraryKey,JSON.stringify(plans));
 if(typeof window!=='undefined')window.dispatchEvent(new Event(itinerariesChanged));
}
export function saveItinerary(storage,draft){const existing=readItineraries(storage);if(existing.length>=3)throw Error('You have three saved trips. Delete one before creating another.');const plan={...validateItinerary(draft),id:(typeof window!=='undefined'&&window.crypto?.randomUUID?.())||Date.now()+':'+Math.random().toString(36).slice(2),createdAt:new Date().toISOString()};writeItineraries(storage,[plan,...existing]);return plan;}
export function itineraryTotals(plan){const items=plan.days.flatMap(d=>d.items);const estimated=items.reduce((s,a)=>s+(a.estimate??0),0);return {estimated,unknown:items.filter(a=>a.estimate===null).length,remaining:plan.budget-estimated};}

export function localDate(d=new Date()){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
export function validDate(s){return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;}
export function tripDate(start,index){const d=new Date((validDate(start)?start:localDate())+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+index);return d.toISOString().slice(0,10);}
export function deleteItinerary(storage,id){writeItineraries(storage,readItineraries(storage).filter(p=>p.id!==id));}
export function updateItinerary(storage,id,patch){const all=readItineraries(storage);const old=all.find(p=>p.id===id);if(!old)throw Error('Trip not found');const next={...old,...validateItinerary({...old,...patch},{allowConfirmedPlaces:true})};writeItineraries(storage,all.map(p=>p.id===id?next:p));return next;}

export function buildStarterItinerary({destination,startDate,days,currency,budget}){
 if(typeof destination!=='string'||!destination.trim())throw Error('Enter a destination.');
 if(!validDate(startDate))throw Error('Choose a valid start date.');
 if(!Number.isInteger(days)||days<1||days>14)throw Error('Choose 1 to 14 days.');
 if(!validDate(tripDate(startDate,days-1)))throw Error('Choose an earlier start date.');
 return validateItinerary({source:'manual',destination:destination.trim(),startDate,currency,budget,days:Array.from({length:days},()=>({items:[
  {time:'09:00',category:'Morning',title:'Choose a morning activity',estimate:null},
  {time:'12:30',category:'Food',title:'Pick somewhere for lunch',estimate:null},
  {time:'15:00',category:'Afternoon',title:'Choose an afternoon activity',estimate:null}
 ]}))});
}
