import {cityKey,holidayRows} from './types.ts';
import type {HolidayCity,HolidaySeed} from './types.ts';

type Year='2026'|'2027';
type DistrictSnapshot={scope:string;aliases:readonly string[];detail:string;rows:readonly HolidaySeed[]};
type YearSnapshot={source:string;nationalRows:readonly HolidaySeed[];districts?:Readonly<Record<string,DistrictSnapshot>>};
type CountrySnapshot={scope:string;years:Partial<Record<Year,YearSnapshot>>};

// Only reviewed official material ships here; the data is not fetched per city.
// The 2027 Ministry table prints the old year on Losar and Guru Rinpoche rows.
// The 2027 month/day values were cross-checked with https://phpa2.gov.bt/holiday-list/.
const snapshots:Readonly<Record<string,CountrySnapshot|undefined>>={
 BT:{scope:'Bhutan',years:{
  '2026':{
   source:'https://www.moha.gov.bt/wp-content/uploads/2025/11/calender-2026.pdf#page=4',
   nationalRows:[
    ["01-02","Winter Solstice (Nyilo)"],
    ["01-19","Traditional Day of Offering"],
    ["02-18","Losar (Bhutanese New Year)"],
    ["02-19","Losar (Bhutanese New Year)"],
    ["02-21","Birth Anniversary of His Majesty the King"],
    ["02-22","Birth Anniversary of His Majesty the King"],
    ["02-23","Birth Anniversary of His Majesty the King"],
    ["04-26","Zhabdrung Kuchoe"],
    ["05-02","Birth Anniversary of the Third Druk Gyalpo"],
    ["05-31","Lord Buddha’s Parinirvana"],
    ["06-24","Birth Anniversary of Guru Rinpoche"],
    ["07-18","First Sermon of Lord Buddha"],
    ["09-23","Blessed Rainy Day"],
    ["10-21","Dassain"],
    ["11-01","Descending Day of Lord Buddha"],
    ["11-01","Coronation of His Majesty the King"],
    ["11-11","Constitution Day and Birth Anniversary of the Fourth Druk Gyalpo"],
    ["12-17","National Day"],
   ],
   districts:{'BT-15':{scope:'Thimphu, Bhutan',aliases:['thimphu','thimphu district','thimphu dzongkhag'],detail:'Listed for Thimphu only in the government holiday schedule.',rows:[
    ["09-17","Thimphu Drubchoe","limited"],
    ["09-21","Thimphu Tshechu","limited"],
    ["09-22","Thimphu Tshechu","limited"],
    ["09-23","Thimphu Tshechu","limited"],
   ]}},
  },
  '2027':{
   source:'https://www.moha.gov.bt/wp-content/uploads/2026/11/Clender-for-Year-2027.pdf#page=4',
   nationalRows:[
    ["01-02","Winter Solstice (Nyilo)"],
    ["01-08","Traditional Day of Offering"],
    ["02-07","Losar (Bhutanese New Year)"],
    ["02-08","Losar (Bhutanese New Year)"],
    ["02-21","Birth Anniversary of His Majesty the King"],
    ["02-22","Birth Anniversary of His Majesty the King"],
    ["02-23","Birth Anniversary of His Majesty the King"],
    ["04-16","Zhabdrung Kuchoe"],
    ["05-02","Birth Anniversary of the Third Druk Gyalpo"],
    ["05-20","Lord Buddha’s Parinirvana"],
    ["07-13","Birth Anniversary of Guru Rinpoche"],
    ["08-06","First Sermon of Lord Buddha"],
    ["09-24","Blessed Rainy Day"],
    ["10-10","Dassain"],
    ["11-01","Coronation of His Majesty the King"],
    ["11-11","Constitution Day and Birth Anniversary of the Fourth Druk Gyalpo"],
    ["11-20","Descending Day of Lord Buddha"],
    ["12-17","National Day"],
   ],
   districts:{'BT-15':{scope:'Thimphu, Bhutan',aliases:['thimphu','thimphu district','thimphu dzongkhag'],detail:'Listed for Thimphu only in the government holiday schedule.',rows:[
    ["10-06","Thimphu Lhamoi Drubchoe","limited"],
    ["10-10","Thimphu Tshechu","limited"],
    ["10-11","Thimphu Tshechu","limited"],
    ["10-12","Thimphu Tshechu","limited"],
   ]}},
  },
 }},
};
const key=(v:string)=>v.trim().normalize('NFKC').toLowerCase();

export function verifiedSnapshotHolidays(city:HolidayCity,year:Year){
 const country=snapshots[city.country];
 if(!country)return undefined;
 const snapshot=country.years[year];
 if(!snapshot)return [];
 const {nationalRows,source,districts}=snapshot;
 const results=holidayRows(year,nationalRows,country.scope,source);
 const parts=city.name.split(',');
 // Search results label administrative areas as city, district, country.
 // Without a verified match, keep nationwide dates but do not infer local ones.
 const candidateKeys=[cityKey(city),...(parts.length===3?[key(parts[1])]:[])];
 for(const district of Object.values(districts??{})){
  if(candidateKeys.some(k=>district.aliases.includes(k))){
   results.push(...holidayRows(year,district.rows.map<HolidaySeed>(([date,name,kind])=>[date,name,kind,district.detail]),district.scope,source));
  }
 }
 return results;
}
