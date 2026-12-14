import {australianHolidays} from './holidays/australia.ts';
import {indonesianHolidays} from './holidays/indonesia.ts';
import {verifiedSnapshotHolidays} from './holidays/verifiedSnapshots.ts';
import {worldHolidays} from './holidays/world.ts';
import type {Holiday,HolidayCity,HolidayKind} from './holidays/types.ts';

const isDate=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
// No inference from event counts, browsers' locale or system date. The curated
// snapshot is shared by app and API so holidays survive provider outages.
export function publicHolidays(city:HolidayCity,from:string,to:string):Holiday[]{
 if(!isDate(from)||!isDate(to)||from>to)return [];
 const seen=new Set<string>(),result:Holiday[]=[];
 for(const year of ['2026','2027'] as const){
  if(year<from.slice(0,4)||year>to.slice(0,4))continue;
  const rows=city.country==='AU'?australianHolidays(city,year):city.country==='ID'?indonesianHolidays(year):verifiedSnapshotHolidays(city,year)??worldHolidays(city,year);
  for(const row of rows){
   const id=row.day+'|'+row.name;
   if(!isDate(row.day)||row.day<from||row.day>to||seen.has(id))continue;
   result.push(row);seen.add(id);
  }
 }
 return result.sort((a,b)=>a.day.localeCompare(b.day)||a.name.localeCompare(b.name));
}
export const holidayLabel:Record<HolidayKind,string>={
 public:'Public holiday',observed:'Observed holiday','part-day':'Part-day public holiday',commemoration:'Commemoration',limited:'Limited-scope holiday',period:'Holiday period',
 'collective-leave':'Collective leave','provisional-public':'Provisional public holiday',
};
