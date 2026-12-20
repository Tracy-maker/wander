import {holidaySubdivisionAliases} from './generatedHolidaySubdivisionAliases.ts';

export function holidaySubdivisionForAdmin1(country:unknown,admin1:unknown):string|undefined{
 if(typeof country!=='string'||!/^[A-Z]{2}$/.test(country)||typeof admin1!=='string'||admin1.length>120)return;
 const aliases=holidaySubdivisionAliases[country];
 const key=admin1.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu,' ');
 if(aliases&&Object.hasOwn(aliases,key))return aliases[key];
}
