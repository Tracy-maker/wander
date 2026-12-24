import {publicHolidays,reviewedHolidaySchedule} from './publicHolidays.ts';
import type {HolidayCity} from './holidays/types.ts';
import type {OpeningHours} from './eventHours.ts';

import type {MappedRainVisit} from './osmRainVisit.ts';

const entityPattern=/^(?:node|way|relation)\/[1-9]\d{0,14}$/;
const dayMs=86_400_000;
const day=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
 Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const week=['Su','Mo','Tu','We','Th','Fr','Sa'];
const time='((?:[01]\\d|2[0-3]):[0-5]\\d|24:00)';
const days='(?:Su|Mo|Tu|We|Th|Fr|Sa)';
const weekdayRule=new RegExp('^('+days+'(?:\\s*[-,]\\s*'+days+')*)\\s+'+time+'-'+time+'$');
const publicHolidayRule=new RegExp('^PH\\s+(?:off|'+time+'-'+time+')$');
type HolidayEvidence={publicDays:Set<string>;uncertainDays:Set<string>;reviewedSchedule:boolean};
const holidayMemo=new Map<string,HolidayEvidence>();
function localHoliday(city:HolidayCity,date:string):boolean|undefined{
 const y=date.slice(0,4),key=JSON.stringify([city.name,city.country,city.zone,city.holidaySubdivision,y]);
 let evidence=holidayMemo.get(key);
 if(!evidence){
  const annual=publicHolidays(city,y+'-01-01',y+'-12-31');
  const confirmed=annual.filter(h=>h.kind==='public'||h.kind==='observed');
  const uncertain=annual.filter(h=>h.kind!=='public'&&h.kind!=='observed');
  if(holidayMemo.size>=24)holidayMemo.delete(holidayMemo.keys().next().value!);
  evidence={publicDays:new Set(confirmed.map(h=>h.day)),uncertainDays:new Set(uncertain.map(h=>h.day)),
   reviewedSchedule:reviewedHolidaySchedule(city,y)};
  holidayMemo.set(key,evidence);
 }
 // A scoped leave, commemoration, part-day holiday, period, or provisional
 // estimate cannot establish the venue's full-day PH opening window.
 if(evidence.publicDays.has(date))return true;
 if(evidence.uncertainDays.has(date)||!evidence.reviewedSchedule)return undefined;
 return false;
}
const interval=(opens:string,closes:string)=>opens<closes&&opens!=='24:00'?{opens,closes}:undefined;
export function recentMappedRainHours(evidence:MappedRainVisit|undefined,city:HolidayCity,today:string,date:string):{
 hours:OpeningHours;url:string;
}|undefined{
 if(!evidence||!entityPattern.test(evidence.entity)||!day(today)||!day(date)||date<today||
  Date.parse(date)-Date.parse(today)>14*dayMs||typeof evidence.hours!=='string'||evidence.hours.length>120||
  ![evidence.hoursChecked,evidence.feeChecked].every(x=>day(x)&&x<=today&&Date.parse(date)-Date.parse(x)<=45*dayMs))return;
 const url='https://www.openstreetmap.org/'+evidence.entity;
 if(evidence.hours.trim()==='24/7')return {url,hours:{opens:'00:00',closes:'24:00'}};
 const hoursByDay=new Map<number,OpeningHours>();
 const rules=evidence.hours.trim().split(';').map(s=>s.trim());
 if(rules.length>8)return;
 let holidayRule:OpeningHours|null|undefined;
 for(const [i,rule] of rules.entries()){
  const ph=rule.match(publicHolidayRule);
  if(ph){
   // Only support the explicit final holiday override: do not interpret an
   // unrecognized seasonal, holiday, overnight or priority expression.
   if(i!==rules.length-1||holidayRule!==undefined)return;
   if(ph[1]){
    holidayRule=interval(ph[1],ph[2]);
    if(!holidayRule)return;
   }else holidayRule=null;
   continue;
  }
  const match=rule.match(weekdayRule);
  if(!match)return;
  const span=interval(match[2],match[3]);
  if(!span)return;
  for(const part of match[1].split(/\s*,\s*/)){
   const [a,b]=part.split(/\s*-\s*/).map(x=>week.indexOf(x));
   for(let wd=a;;wd=(wd+1)%7){
    if(hoursByDay.has(wd))return;
    hoursByDay.set(wd,span);
    if(wd===(b??a))break;
   }
  }
 }
 const isHoliday=localHoliday(city,date);
 if(isHoliday===undefined)return; // The location's calendar is not covered.
 const hours=isHoliday?holidayRule:hoursByDay.get(new Date(date).getUTCDay());
 return hours?{url,hours}:undefined;
}
