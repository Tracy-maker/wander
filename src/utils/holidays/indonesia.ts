import {holidayRows} from './types.ts';
import type {HolidayKind,HolidaySeed} from './types.ts';

// Annual schedules from the Indonesian government's joint ministerial decrees.
// Scope is national: no city-name or time-zone whitelist is needed here.
type Year = '2026'|'2027';
const source:Record<Year,string>={
 '2026':'https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026',
 '2027':'https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027',
};
type DateRow = [day:string,name:string,kind?:HolidayKind,detail?:string];
const calendar:Record<Year,DateRow[]>={
 '2026':[
  ["01-01","New Year’s Day"],
  ["01-16","Isra Mi’raj"],
  ["02-16","Chinese New Year (collective leave)","collective-leave"],
  ["02-17","Chinese New Year"],
  ["03-18","Nyepi (collective leave)","collective-leave"],
  ["03-19","Nyepi","public","The Balinese Hindu New Year and a day of silence. Check local travel and opening arrangements."],
  ["03-20","Eid al-Fitr (collective leave)","collective-leave"],
  ["03-21","Eid al-Fitr"],
  ["03-22","Eid al-Fitr"],
  ["03-23","Eid al-Fitr (collective leave)","collective-leave"],
  ["03-24","Eid al-Fitr (collective leave)","collective-leave"],
  ["04-03","Good Friday"],
  ["04-05","Easter Sunday"],
  ["05-01","International Workers’ Day"],
  ["05-14","Ascension Day"],
  ["05-15","Ascension Day (collective leave)","collective-leave"],
  ["05-27","Eid al-Adha"],
  ["05-28","Eid al-Adha (collective leave)","collective-leave"],
  ["05-31","Vesak Day"],
  ["06-01","Pancasila Day"],
  ["06-16","Islamic New Year"],
  ["08-17","Independence Day"],
  ["08-25","Prophet Muhammad’s Birthday"],
  ["12-24","Christmas (collective leave)","collective-leave"],
  ["12-25","Christmas Day"],
 ],
 '2027':[
  ["01-01","New Year’s Day"],
  ["01-05","Isra Mi’raj"],
  ["02-05","Chinese New Year (collective leave)","collective-leave"],
  ["02-06","Chinese New Year"],
  ["03-08","Nyepi","public","The Balinese Hindu New Year and a day of silence. Check local travel and opening arrangements."],
  ["03-09","Eid al-Fitr (collective leave)","collective-leave"],
  ["03-10","Eid al-Fitr","provisional-public"],
  ["03-11","Eid al-Fitr","provisional-public"],
  ["03-12","Eid al-Fitr (collective leave)","collective-leave"],
  ["03-15","Eid al-Fitr (collective leave)","collective-leave"],
  ["03-25","Good Friday (collective leave)","collective-leave"],
  ["03-26","Good Friday"],
  ["03-28","Easter Sunday"],
  ["05-01","International Workers’ Day"],
  ["05-06","Ascension Day"],
  ["05-17","Eid al-Adha","provisional-public"],
  ["05-18","Eid al-Adha (collective leave)","collective-leave"],
  ["05-19","Vesak Day (collective leave)","collective-leave"],
  ["05-20","Vesak Day"],
  ["06-01","Pancasila Day"],
  ["06-06","Islamic New Year"],
  ["08-15","Prophet Muhammad’s Birthday"],
  ["08-17","Independence Day"],
  ["12-24","Christmas (collective leave)","collective-leave"],
  ["12-25","Christmas Day"],
  ["12-26","Isra Mi’raj"],
 ],
};
const collectiveLeave='The national calendar lists this day as cuti bersama (collective leave), not a public holiday. Private-sector and venue opening hours may differ.';
const provisionalPublic='This date is scheduled in the national calendar and remains subject to confirmation by Indonesia’s Minister of Religious Affairs.';
export function indonesianHolidays(value:string){
 if(!Object.hasOwn(calendar,value))return [];
 const year=value as keyof typeof calendar;
 const rows:HolidaySeed[]=calendar[year].map(([day,name,kind,detail])=>[
  day,name,kind,detail??(kind==='collective-leave'?collectiveLeave:kind==='provisional-public'?provisionalPublic:undefined),
 ]);
 return holidayRows(year,rows,'Indonesia',source[year]);
}
