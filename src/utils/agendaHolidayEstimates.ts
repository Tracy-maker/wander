import {publicHolidays} from './publicHolidays.ts';
import {holidayRuleEstimatesForYear} from './holidays/ruleEstimates.ts';
import type {Holiday,HolidayCity} from './holidays/types.ts';
const isDate=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;

// Keep estimates separate from the existing observed/reviewed data contract. An
// evidenced location-year wins as a whole: guessing around partial official
// lists can contradict recorded local exceptions or add translated duplicates.
export function agendaHolidayEstimates(city:HolidayCity,from:string,to:string):Holiday[]{
 if(!isDate(from)||!isDate(to)||from>to)return [];
 const result:Holiday[]=[];
 for(let value=Number(from.slice(0,4));value<=Number(to.slice(0,4));value++){
  const year=String(value).padStart(4,'0');
  const potential=holidayRuleEstimatesForYear(city,year);
  if(!potential.length||publicHolidays(city,year+'-01-01',year+'-12-31').length)continue;
  result.push(...potential.filter(row=>row.day>=from&&row.day<=to));
 }
 return result;
}
