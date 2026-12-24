import {cityKey,holidayRows} from './types.ts';
import type {HolidayCity,HolidaySeed} from './types.ts';

type Year='2026'|'2027';
type State='ACT'|'NSW'|'NT'|'QLD'|'SA'|'TAS'|'VIC'|'WA';
const fwo=(year:Year)=>'https://www.fairwork.gov.au/employment-conditions/public-holidays/'+year+'-public-holidays';
const anzacSource='https://www.dva.gov.au/media/media-backgrounders/anzac-day';
const anzac='A day of remembrance for Australians and New Zealanders who served and died in war and service.';
const states:Record<State,string>={ACT:'Australian Capital Territory',NSW:'New South Wales',NT:'Northern Territory',QLD:'Queensland',SA:'South Australia',TAS:'Tasmania',VIC:'Victoria',WA:'Western Australia'};
// Select the jurisdiction from an explicitly reviewed city and zone, not from
// a timezone alone: Canberra and Sydney share a zone but not a holiday calendar.
const profiles:Record<string,[State,string]>={
 canberra:['ACT','Australia/Sydney'],sydney:['NSW','Australia/Sydney'],newcastle:['NSW','Australia/Sydney'],wollongong:['NSW','Australia/Sydney'],
 darwin:['NT','Australia/Darwin'],brisbane:['QLD','Australia/Brisbane'],'gold coast':['QLD','Australia/Brisbane'],
 adelaide:['SA','Australia/Adelaide'],hobart:['TAS','Australia/Hobart'],melbourne:['VIC','Australia/Melbourne'],geelong:['VIC','Australia/Melbourne'],
 perth:['WA','Australia/Perth'],fremantle:['WA','Australia/Perth'],
};
const easter:Record<Year,[string,string,string,string]>={'2026':['04-03','04-04','04-05','04-06'],'2027':['03-26','03-27','03-28','03-29']};
const kingCommon:Record<Year,string>={'2026':'06-08','2027':'06-14'};
const marchSecond:Record<Year,string>={'2026':'03-09','2027':'03-08'};
const mayFirst:Record<Year,string>={'2026':'05-04','2027':'05-03'};
const octFirst:Record<Year,string>={'2026':'10-05','2027':'10-04'};
const waJune:Record<Year,string>={'2026':'06-01','2027':'06-07'};
const regional:Record<string,{source?:string;scope:string;years:Partial<Record<Year,HolidaySeed[]>>}>={
 melbourne:{scope:'Melbourne area, Victoria',years:{'2026':[['11-03','Melbourne Cup Day','public','A public holiday for the Melbourne Cup horse race; some regional areas use a different day.']],'2027':[['11-02','Melbourne Cup Day','public','A public holiday for the Melbourne Cup horse race; some regional areas use a different day.']]}},
 brisbane:{scope:'Brisbane area, Queensland',years:{'2026':[['08-12','Royal Queensland Show (Ekka)','public','The Brisbane public holiday for the annual agricultural show.']],'2027':[['08-11','Royal Queensland Show (Ekka)','public','The Brisbane public holiday for the annual agricultural show.']]}},
 hobart:{scope:'Hobart area, Tasmania',years:{'2026':[['02-09','Royal Hobart Regatta','public','A local public holiday tied to Hobart’s waterfront regatta.'],['10-22','Royal Hobart Show','public','A local public holiday tied to Hobart’s agricultural show.']],'2027':[['02-08','Royal Hobart Regatta','public','A local public holiday tied to Hobart’s waterfront regatta.'],['10-21','Royal Hobart Show','public','A local public holiday tied to Hobart’s agricultural show.']]}},
 darwin:{source:'https://nt.gov.au/nt-public-holidays',scope:'Darwin area, Northern Territory',years:{'2026':[['07-24','Darwin Show Day','public','A local public holiday for the Royal Darwin Show.']],'2027':[['07-23','Darwin Show Day','public','A local public holiday for the Royal Darwin Show.']]}},
 geelong:{source:'https://business.vic.gov.au/business-information/public-holidays/victorian-non-metropolitan-public-holidays-2026',scope:'Greater Geelong, Victoria',years:{'2026':[['10-21','Geelong Cup Day','public','Greater Geelong observes this date instead of Melbourne Cup Day.']]}},

};
// A confirmed metropolitan jurisdiction can use an unmarked date from the
// existing annual public-holiday schedule. Unknown locality is not proof that
// the national subset covers all relevant dates. Keep known unfinished years
// (e.g. a still-unannounced Victorian date) out of this negative-evidence gate.
export function australianHolidayScheduleReviewed(city:HolidayCity,year:string){
 if(city.country!=='AU'||(year!=='2026'&&year!=='2027'))return false;
 const key=cityKey(city),match=Object.hasOwn(profiles,key)?profiles[key]:undefined;
 if(!match||match[1]!==city.zone||(city.holidaySubdivision&&city.holidaySubdivision!=='AU-'+match[0]))return false;
 if(year==='2027'&&match[0]==='VIC')return false;
 return true;
}

export function australianHolidays(city:HolidayCity,year:string){
 if((year!=='2026'&&year!=='2027')||city.country!=='AU'||!city.zone.startsWith('Australia/'))return [];
 const key=cityKey(city),match=Object.hasOwn(profiles,key)?profiles[key]:undefined;
 // Prefer explicit country-scoped administrative data for statewide holidays;
 // reviewed city/zone pairs remain the backward-compatible fallback. No city
 // is added per search result, and a statewide code cannot prove a metro day.
 const code=city.holidaySubdivision?.match(/^AU-([A-Z]{2,3})$/)?.[1];
 const explicit=code&&Object.hasOwn(states,code)?code as State:undefined;
 const localMatch=match?.[1]===city.zone?match[0]:undefined;
 const state=explicit??localMatch;
 const [good,sat,sun,mon]=easter[year],source=fwo(year);
 const rows=holidayRows(year,[['01-01','New Year’s Day'],['01-26','Australia Day'],[good,'Good Friday'],[mon,'Easter Monday'],['12-25','Christmas Day']],'Australia',source);
 const add=(...more:HolidaySeed[])=>rows.push(...holidayRows(year,more,state?states[state]:'Australia',source));
 const actual=year==='2026'||Boolean(state&&!['NT','QLD'].includes(state));
 rows.push(...holidayRows(year,[['04-25','Anzac Day',actual?'public':'commemoration',anzac]],actual&&state?states[state]:'Australia',actual?source:anzacSource));
 if(!state)return rows;
 if(['ACT','NSW','WA'].includes(state)){
  if(year==='2026'||state!=='ACT')add([year==='2026'?'04-27':'04-26','Anzac Day (additional day)','observed',anzac+' This is the additional public holiday in this jurisdiction.']);
  else {
   const sunday=rows.find(x=>x.day==='2027-04-25')!;
   sunday.name='Anzac Day (additional day)';sunday.kind='observed';
   add(['04-26','Anzac Day','observed',anzac+' The ACT observes the main public holiday on Monday this year.']);
  }
 }
 if(year==='2027'&&['NT','QLD'].includes(state))add(['04-26','Anzac Day (observed)','observed',anzac+' The public holiday falls on Monday this year.']);
 if(state!=='TAS')add([sun,'Easter Sunday']);
 else if(year==='2027')rows.push(...holidayRows(year,[[sun,'Easter Sunday']],states.TAS,'https://www.legislation.tas.gov.au/view/whole/html/inforce/current/act-2000-096'));
 if(state!=='WA'&&state!=='TAS')add([sat,'Easter Saturday']);
 if(state==='TAS')add([year==='2026'?'04-07':'03-30','Easter Tuesday','limited','Generally applies to the Tasmanian public service only.']);
 if(!['WA','QLD'].includes(state))add([kingCommon[year],'King’s Birthday']);
 if(state==='WA'&&localMatch===state&&['perth','fremantle'].includes(key))add([year==='2026'?'09-28':'09-27','King’s Birthday','public','The date used in the Perth area; some regional WA areas celebrate on a different date.']);
 if(state==='QLD')add([octFirst[year],'King’s Birthday'],[mayFirst[year],'Labour Day'],['12-24','Christmas Eve','part-day','Public holiday from 6 pm to midnight, local time.']);
 if(state==='NT')add([mayFirst[year],'May Day'],[year==='2026'?'08-03':'08-02','Picnic Day','public','A Northern Territory public holiday.']);
 if(state==='SA'||state==='NT')add(['12-24','Christmas Eve','part-day','Public holiday from 7 pm to midnight, local time.'],['12-31','New Year’s Eve','part-day','Public holiday from 7 pm to midnight, local time.']);
 if(state==='ACT')add([marchSecond[year],'Canberra Day','public','A holiday marking the naming of Canberra.'],[year==='2026'?'06-01':'05-31','Reconciliation Day','public','An ACT holiday recognising reconciliation with Aboriginal and Torres Strait Islander peoples.']);
 if(['ACT','SA','NSW'].includes(state))add([octFirst[year],'Labour Day']);
 if(state==='SA')add([marchSecond[year],'Adelaide Cup Day','public','A South Australian holiday associated with the Adelaide Cup horse race.']);
 if(state==='TAS')add([marchSecond[year],'Eight Hours Day']);
 if(state==='VIC'){
  add([marchSecond[year],'Labour Day']);
  if(year==='2026')add(['09-25','Friday before the AFL Grand Final']);
  // A date has not been confirmed for the 2027 AFL public holiday in the source.
 }
 if(state==='WA')add([year==='2026'?'03-02':'03-01','Labour Day'],[waJune[year],'Western Australia Day','public','A statewide holiday celebrating Western Australia.']);
 const boxing=state==='SA'?'Proclamation Day holiday':'Boxing Day',boxingObserved='12-28';
 if(state!=='TAS')add(['12-26',boxing]);
 add([boxingObserved,boxing+' (observed)','observed','An additional or substitute holiday for the weekend date.']);
 if(year==='2027')add(['12-27','Christmas Day (additional day)','observed','An additional public holiday for Christmas falling on Saturday.']);
 const metro=Object.hasOwn(regional,key)?regional[key]:undefined;
 if(metro&&localMatch===state)rows.push(...holidayRows(year,metro.years[year]??[],metro.scope,metro.source??source));
 return rows;
}
