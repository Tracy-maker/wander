import {holidayRows} from './types.ts';
import type {HolidaySeed} from './types.ts';

// DGPA government-office calendar, official yearly CSVs via the Taiwan Open
// Data Platform (dataset 14718, Government Open Data License v1.0). Include only
// the named holidays and DGPA compensatory dates, not ordinary weekend days.
const detail='DGPA government-office calendar, Taiwan. Private business hours may differ.';
const years={
 '2026':{
  source:'https://www.dgpa.gov.tw/information?pid=12574&uid=82',
  days:[
   ['01-01','New Year’s Day'],
   ['02-15','Day before Lunar New Year’s Eve'],
   ['02-16','Lunar New Year’s Eve'],
   ['02-17','Lunar New Year'],
   ['02-18','Lunar New Year (day 2)'],
   ['02-19','Lunar New Year (day 3)'],
   ['02-20','Day before Lunar New Year’s Eve (observed)','observed'],
   ['02-27','Peace Memorial Day (observed)','observed'],
   ['02-28','Peace Memorial Day'],
   ['04-03','Children’s Day (observed)','observed'],
   ['04-04','Children’s Day'],
   ['04-05','Tomb-Sweeping Day'],
   ['04-06','Tomb-Sweeping Day (observed)','observed'],
   ['05-01','Labour Day'],
   ['06-19','Dragon Boat Festival'],
   ['09-25','Mid-Autumn Festival'],
   ['09-28','Teachers’ Day'],
   ['10-09','National Day (observed)','observed'],
   ['10-10','National Day'],
   ['10-25','Taiwan Retrocession and Battle of Guningtou Memorial Day'],
   ['10-26','Taiwan Retrocession and Battle of Guningtou Memorial Day (observed)','observed'],
   ['12-25','Constitution Day'],
  ],
 },
 '2027':{
  source:'https://www.dgpa.gov.tw/information?pid=12983&uid=82',
  days:[
   ['01-01','New Year’s Day'],
   ['02-04','Day before Lunar New Year’s Eve'],
   ['02-05','Lunar New Year’s Eve'],
   ['02-06','Lunar New Year'],
   ['02-07','Lunar New Year (day 2)'],
   ['02-08','Lunar New Year (day 3)'],
   ['02-09','Lunar New Year (observed)','observed'],
   ['02-10','Lunar New Year (day 2, observed)','observed'],
   ['02-28','Peace Memorial Day'],
   ['03-01','Peace Memorial Day (observed)','observed'],
   ['04-04','Children’s Day'],
   ['04-05','Tomb-Sweeping Day'],
   ['04-06','Children’s Day (observed)','observed'],
   ['04-30','Labour Day (observed)','observed'],
   ['05-01','Labour Day'],
   ['06-09','Dragon Boat Festival'],
   ['09-15','Mid-Autumn Festival'],
   ['09-28','Teachers’ Day'],
   ['10-10','National Day'],
   ['10-11','National Day (observed)','observed'],
   ['10-25','Taiwan Retrocession and Battle of Guningtou Memorial Day'],
   ['12-24','Constitution Day (observed)','observed'],
   ['12-25','Constitution Day'],
   ['12-31','New Year’s Day 2028 (observed)','observed'],
  ],
 },
} satisfies Record<string,{source:string;days:HolidaySeed[]}>;

export function taiwanHolidays(value:string){
 if(!Object.hasOwn(years,value))return [];
 const year=value as keyof typeof years;
 const {source,days}=years[year];
 return holidayRows(year,days,'Taiwan',source).map(row=>({...row,detail}));
}
