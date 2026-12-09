export const itineraryKey='wander.pip.itineraries.v1';
export function validateItinerary(p){
 if(!p||typeof p.destination!=='string'||!p.destination.trim()||!Number.isFinite(p.budget)||p.budget<=0||! /^[A-Z]{3}$/.test(p.currency)||!Array.isArray(p.days)||p.days.length<1||p.days.length>14)throw Error('Invalid itinerary');
 const days=p.days.map((d,i)=>{if(!Array.isArray(d.items)||!d.items.length||d.items.length>12)throw Error('Invalid day');return {day:i+1,items:d.items.map(a=>{if(typeof a.title!=='string'||!a.title.trim()||typeof a.time!=='string')throw Error('Invalid activity');return {title:a.title.slice(0,180),time:a.time.slice(0,30),category:String(a.category||'Activity').slice(0,40),estimate:typeof a.estimate==='number'&&Number.isFinite(a.estimate)&&a.estimate>=0?a.estimate:null};})};});
 return {destination:p.destination.slice(0,120),currency:p.currency,budget:p.budget,days};
}
export function readItineraries(storage){try{const a=JSON.parse(storage.getItem(itineraryKey)||'[]');return Array.isArray(a)?a:[];}catch{return [];}}
export function saveItinerary(storage,draft){const plan={...validateItinerary(draft),id:(typeof window!=='undefined'&&window.crypto?.randomUUID?.())||Date.now()+':'+Math.random().toString(36).slice(2),createdAt:new Date().toISOString()};storage.setItem(itineraryKey,JSON.stringify([plan,...readItineraries(storage)].slice(0,50)));return plan;}
export function itineraryTotals(plan){const items=plan.days.flatMap(d=>d.items);const estimated=items.reduce((s,a)=>s+(a.estimate??0),0);return {estimated,unknown:items.filter(a=>a.estimate===null).length,remaining:plan.budget-estimated};}
