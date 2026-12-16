import {holidayRuleCalendar,holidayRuleNames,holidayRuleVersion} from './generatedRuleHolidayIndex.ts';
import type {Holiday,HolidayCity} from './types.ts';

const countryNames=new Intl.DisplayNames(['en'],{type:'region'});
const source='https://github.com/vacanza/holidays/tree/v'+holidayRuleVersion;

export function validHolidaySubdivision(country:string,value:unknown):string|undefined{
 if(!/^[A-Z]{2}$/.test(country)||typeof value!=='string')return;
 return new RegExp('^'+country+'-[A-Z0-9]{1,3}$').test(value)?value:undefined;
}

export function holidayRuleEstimatesForYear(city:HolidayCity,year:string):Holiday[]{
 if(!/^[A-Z]{2}$/.test(city.country)||!/^\d{4}$/.test(year))return [];
 const profiles=holidayRuleCalendar[year];
 if(!profiles)return [];
 const subdivision=validHolidaySubdivision(city.country,city.holidaySubdivision);
 const local=subdivision?profiles[subdivision]:undefined;
 const national=profiles[city.country];
 if(!national)return [];
 const label=countryNames.of(city.country)??city.country;
 const scope=local?label+' · '+subdivision:label+' · National rules';
 const result:Holiday[]=[];
 const dates=new Map<number,number>();
 for(const encoded of [national,local??[]]){
  for(let i=0;i<encoded.length;i+=2){
   if(encoded[i+1]===-1)dates.delete(encoded[i]);
   else dates.set(encoded[i],encoded[i+1]);
  }
 }
 for(const [day,name] of [...dates].sort((a,b)=>a[0]-b[0])){
  const md=String(day).padStart(4,'0');
  result.push({day:year+'-'+md.slice(0,2)+'-'+md.slice(2),name:holidayRuleNames[name],
   kind:'rule-estimate',scope,source,
   detail:'Calculated from holiday rules, not an official announcement. Regional exceptions and special dates may differ.'});
 }
 return result;
}
