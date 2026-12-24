import {spanishHolidays} from './holidays/spain.ts';
import {australianHolidays,australianHolidayScheduleReviewed} from './holidays/australia.ts';
import {taiwanHolidays} from './holidays/taiwan.ts';
import {indonesianHolidays} from './holidays/indonesia.ts';
import {verifiedSnapshotHolidays} from './holidays/verifiedSnapshots.ts';
import {reviewedNationalIndex} from './holidays/reviewedNationalIndex.ts';
import {worldHolidays,worldHolidayScheduleReviewed} from './holidays/world.ts';
import type {Holiday,HolidayCity,HolidayKind} from './holidays/types.ts';

const isDate=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
// No inference from event counts, browsers' locale or system date. The curated
// snapshot is shared by app and API so holidays survive provider outages.
const countryLabels=new Intl.DisplayNames(['en'],{type:'region'});
const countryCalendars:Partial<Record<string,(city:HolidayCity,year:string)=>Holiday[]>>={
 AU:australianHolidays,
 ID:(_city,year)=>indonesianHolidays(year),
 TW:(_city,year)=>taiwanHolidays(year),
 // Madrid's existing source independently lists two city-only holidays.
 ES:(city,year)=>[...spanishHolidays(city,year),...(!city.holidaySubdivision||city.holidaySubdivision==='ES-MD'?worldHolidays(city,year).filter(row=>row.day.endsWith('-05-15')||row.day.endsWith('-11-09')):[])],
};
export function publicHolidays(city:HolidayCity,from:string,to:string):Holiday[]{
 if(!isDate(from)||!isDate(to)||from>to)return [];
 const seen=new Set<string>(),result:Holiday[]=[];
 // Select by requested local calendar years, not server time or a fixed release horizon.
 for(let value=Number(from.slice(0,4));value<=Number(to.slice(0,4));value++){
  const year=String(value).padStart(4,'0');
  const rows=countryCalendars[city.country]?.(city,year)??verifiedSnapshotHolidays(city,year)??worldHolidays(city,year);
  const published=reviewedNationalIndex[city.country]?.[year]??[];
  const scope=published.length?countryLabels.of(city.country)??city.country:'';
  const official=published.map(([day,name,kind,source])=>({day,name,kind,source,scope,detail:'Local opening hours may differ.'}));
  for(const row of [...rows,...official]){
   const id=row.day+'|'+row.name;
   if(!isDate(row.day)||!row.day.startsWith(year+'-')||row.day<from||row.day>to||seen.has(id))continue;
   result.push(row);seen.add(id);
  }
 }
 return result.sort((a,b)=>a.day.localeCompare(b.day)||a.name.localeCompare(b.name));
}
// A positive reviewed holiday is not a certificate that every other date
// is ordinary. Only annual jurisdiction schedules explicitly supported by
// the current calendar qualify for negative evidence used by venue scheduling.
// National rules and partial reviewed profiles intentionally do not qualify.
export function reviewedHolidaySchedule(city:HolidayCity,year:string):boolean {
 if(city.country==='AU')return australianHolidayScheduleReviewed(city,year);
 if(year==='2026'||year==='2027'){
  // These annual national publications already back the corresponding complete
  // calendar profiles. An explicitly listed provisional/limited date still
  // has to be treated as uncertain by the venue caller.
  if(city.country==='ID')return ['Asia/Jakarta','Asia/Pontianak','Asia/Makassar','Asia/Jayapura'].includes(city.zone);
  if(city.country==='JP')return city.zone==='Asia/Tokyo';
  if(city.country==='SG')return city.zone==='Asia/Singapore';
 }
 // No inference about federal, local or regional holidays from annual row
 // counts. Other jurisdictions continue to expose their reviewed dates, and
 // independent directly verified venue-hours evidence remains usable.
 return worldHolidayScheduleReviewed(city,year);
}
export const holidayLabel:Record<HolidayKind,string>={
 public:'Public holiday',observed:'Observed holiday','part-day':'Part-day public holiday',commemoration:'Commemoration',limited:'Limited-scope holiday',period:'Holiday period',
 'collective-leave':'Collective leave','provisional-public':'Provisional public holiday','rule-estimate':'Rule-based estimate',
};
