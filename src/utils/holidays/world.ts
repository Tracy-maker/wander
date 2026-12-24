import {asianHolidays} from './asia.ts';
import {cityKey,holidayRows} from './types.ts';
import type {HolidayCity,HolidaySeed} from './types.ts';
import {franceHolidays,ukHolidays} from './gov-snapshots.ts';

type Profile={country:string;zones?:string[];cities?:string[];scope:string;source:string|Partial<Record<string,string>>;years:Partial<Record<string,HolidaySeed[]>>};
const profiles:Profile[]=[
 {country:'DE',zones:['Europe/Berlin'],cities:['berlin'],scope:'Berlin, Germany',source:'https://www.berlin.de/tourismus/infos/1887651-1721039-feiertage-schulferien.html',years:{
  '2026':[['01-01','New Year’s Day'],['03-08','International Women’s Day'],['04-03','Good Friday'],['04-06','Easter Monday'],['05-01','Labour Day'],['05-14','Ascension Day'],['05-25','Whit Monday'],['10-03','German Unity Day'],['12-25','Christmas Day'],['12-26','Second Day of Christmas']],
  '2027':[['01-01','New Year’s Day'],['03-08','International Women’s Day'],['03-26','Good Friday'],['03-29','Easter Monday'],['05-01','Labour Day'],['05-06','Ascension Day'],['05-17','Whit Monday'],['10-03','German Unity Day'],['12-25','Christmas Day'],['12-26','Second Day of Christmas']]}},
 {country:'IT',zones:['Europe/Rome'],scope:'Italy',source:'https://presidenza.governo.it/ufficio_cerimoniale/cerimoniale/giornate.html',years:{
  '2026':[['01-01','New Year’s Day'],['01-06','Epiphany'],['04-06','Easter Monday'],['04-25','Liberation Day'],['05-01','Labour Day'],['06-02','Republic Day'],['08-15','Assumption Day'],['11-01','All Saints’ Day'],['12-08','Immaculate Conception'],['12-25','Christmas Day'],['12-26','Saint Stephen’s Day']],
  '2027':[['01-01','New Year’s Day'],['01-06','Epiphany'],['03-29','Easter Monday'],['04-25','Liberation Day'],['05-01','Labour Day'],['06-02','Republic Day'],['08-15','Assumption Day'],['11-01','All Saints’ Day'],['12-08','Immaculate Conception'],['12-25','Christmas Day'],['12-26','Saint Stephen’s Day']]}},
 {country:'IT',zones:['Europe/Rome'],scope:'Italy',source:'https://www.gazzettaufficiale.it/eli/id/2025/10/10/25G00153/SG',years:{
  '2026':[['10-04','Saint Francis of Assisi']], '2027':[['10-04','Saint Francis of Assisi']]}},
 {country:'IT',zones:['Europe/Rome'],cities:['rome','roma'],scope:'Rome, Italy',source:'https://www.gazzettaufficiale.it/atto/serie_generale/caricaArticoloDefault/originario?atto.codiceRedazionale=085U0792&atto.dataPubblicazioneGazzetta=1985-12-31&atto.tipoProvvedimento=DECRETO+DEL+PRESIDENTE+DELLA+REPUBBLICA',years:{
  '2026':[['06-29','Saints Peter and Paul','public','Rome’s holiday honouring its patron saints.']],
  '2027':[['06-29','Saints Peter and Paul','public','Rome’s holiday honouring its patron saints.']]}},
 {country:'ES',zones:['Europe/Madrid'],cities:['madrid'],scope:'City of Madrid, Spain',source:'https://datos.madrid.es/dataset/300082-0-calendario_laboral',years:{
  '2026':[['05-15','San Isidro','public','Madrid celebrates one of its patron saints.'],['11-09','Our Lady of Almudena'],['12-07','Constitution Day (observed)','observed']],
  '2027':[['05-15','San Isidro','public','Madrid celebrates one of its patron saints.'],['08-16','Assumption Day (observed)','observed'],['11-09','Our Lady of Almudena'],['12-06','Constitution Day']]}},
 {country:'RU',zones:['Europe/Moscow'],scope:'Russia',source:{
  '2026':'https://publication.pravo.gov.ru/document/0001202509240023','2027':'https://www.meteorf.gov.ru/press/newsactual/45104/'},years:{
  '2026':[['01-09','New Year holiday (transferred day)','observed'],['12-31','New Year holiday (transferred day)','observed']],
  '2027':[['02-22','Transferred day off','observed','The government moved the weekend rest day from 20 February to 22 February.'],['11-05','Transferred day off','observed'],['12-31','Transferred day off','observed']]}},
 {country:'ZA',zones:['Africa/Johannesburg'],scope:'South Africa',source:'https://www.gov.za/about-sa/public-holidays',years:{
  '2026':[['01-01','New Year’s Day'],['03-21','Human Rights Day'],['04-03','Good Friday'],['04-06','Family Day'],['04-27','Freedom Day'],['05-01','Workers’ Day'],['06-16','Youth Day'],['08-09','National Women’s Day'],['08-10','National Women’s Day (observed)','observed'],['09-24','Heritage Day'],['12-16','Day of Reconciliation'],['12-25','Christmas Day'],['12-26','Day of Goodwill']],
  '2027':[['01-01','New Year’s Day'],['03-21','Human Rights Day'],['03-22','Human Rights Day (observed)','observed'],['03-26','Good Friday'],['03-29','Family Day'],['04-27','Freedom Day'],['05-01','Workers’ Day'],['06-16','Youth Day'],['08-09','National Women’s Day'],['09-24','Heritage Day'],['12-16','Day of Reconciliation'],['12-25','Christmas Day'],['12-26','Day of Goodwill'],['12-27','Day of Goodwill (observed)','observed','A public holiday on Sunday also makes the following Monday a public holiday.']]}},
 {country:'EG',zones:['Africa/Cairo'],scope:'Egypt',source:'https://www.presidency.eg/en/مصر/العطلات-الرسمية',years:{
  '2026':[['01-29','January Revolution and Police Day (observed)','observed'],['07-02','June 30 Revolution (observed)','observed']]}},
 {country:'KE',zones:['Africa/Nairobi'],scope:'Kenya',source:'https://kenyalaw.org/akn/ke/act/1912/21/eng@2024-04-26',years:{
  '2026':[['10-10','Mazingira Day'],['12-12','Jamhuri Day']],
  '2027':[['10-11','Mazingira Day (observed)','observed'],['12-13','Jamhuri Day (observed)','observed']]}},
 {country:'KE',zones:['Africa/Nairobi'],scope:'Kenya',source:'https://new.kenyalaw.org/akn/ke/officialGazette/2026-03-18/50/eng%402026-03-18/source.pdf',years:{'2026':[['03-20','Eid al-Fitr']]}},
 {country:'NG',zones:['Africa/Lagos'],scope:'Nigeria',source:'https://fmino.gov.ng/federal-government-declares-june-12-2026-public-holiday-in-commemoration-of-democracy-day/',years:{'2026':[['06-12','Democracy Day']]}},
 {country:'NG',zones:['Africa/Lagos'],scope:'Nigeria',source:'https://fmino.gov.ng/federal-government-declares-thursday-19th-and-friday-20th-march-2026-as-public-holidays-to-mark-eid-ul-fitr/',years:{'2026':[['03-19','Eid al-Fitr'],['03-20','Eid al-Fitr']]}},
 {country:'MA',zones:['Africa/Casablanca'],scope:'Morocco',source:'https://maroc.ma/en/morocco/religious-and-national-holidays',years:{
  '2026':[['01-14','Amazigh New Year'],['10-31','Unity Day'],['11-18','Independence Day']],
  '2027':[['01-14','Amazigh New Year'],['10-31','Unity Day'],['11-18','Independence Day']]}},
 {country:'CA',zones:['America/Toronto','America/Montreal'],cities:['montreal','montréal'],scope:'Quebec, Canada',source:'https://www.cnesst.gouv.qc.ca/en/working-conditions/leave/statutory-holidays/statutory-holidays',years:{
  '2026':[['06-24','Quebec National Holiday'],['12-25','Christmas Day']], '2027':[['06-24','Quebec National Holiday'],['12-25','Christmas Day']]}},
 {country:'CA',zones:['America/Toronto'],cities:['toronto'],scope:'Ontario, Canada',source:'https://www.ontario.ca/document/your-guide-employment-standards-act-0/public-holidays',years:{
  '2026':[['12-25','Christmas Day'],['12-26','Boxing Day']], '2027':[['12-25','Christmas Day'],['12-26','Boxing Day']]}},
 {country:'CA',zones:['America/Toronto'],cities:['toronto'],scope:'City of Toronto offices',source:'https://www.toronto.ca/home/contact-us/statutory-holidays/',years:{
  '2026':[['08-03','Simcoe Day','limited','Listed for City of Toronto offices. Other schedules may differ.'],['12-28','Boxing Day (observed)','limited','Observed on this date by City of Toronto offices. Other schedules may differ.']]}},
 {country:'BR',zones:['America/Sao_Paulo'],scope:'Brazil',source:'https://www.planalto.gov.br/ccivil_03/leis/2002/l10607.htm',years:{
  '2026':[['12-25','Christmas Day']], '2027':[['12-25','Christmas Day']]}},
 {country:'BR',zones:['America/Sao_Paulo'],cities:['são paulo','sao paulo'],scope:'São Paulo city, Brazil',source:'https://legislacao.prefeitura.sp.gov.br/lei-20000-de-19-de-julho-de-2007/consolidado',years:{
  '2026':[['01-25','São Paulo Anniversary'],['06-04','Corpus Christi']], '2027':[['01-25','São Paulo Anniversary'],['05-27','Corpus Christi']]}},
 {country:'BR',zones:['America/Sao_Paulo'],cities:['são paulo','sao paulo'],scope:'São Paulo state, Brazil',source:'https://www.al.sp.gov.br/repositorio/legislacao/lei/1997/lei-9497-05.03.1997.html',years:{
  '2026':[['07-09','Constitutionalist Revolution Day']], '2027':[['07-09','Constitutionalist Revolution Day']]}},
 {country:'FJ',zones:['Pacific/Fiji'],scope:'Fiji',source:'https://www.fiji.gov.fj/public-holidays/',years:{
  '2026':[['10-10','Fiji Day'],['11-09','Diwali']], '2027':[['10-11','Fiji Day (observed)','observed'],['10-29','Diwali']]}},
 {country:'EG',zones:['Africa/Cairo'],scope:'Egypt',source:'https://www.presidency.eg/en/مصر/العطلات-الرسمية',years:{
  '2026':[['03-19','Eid al-Fitr holiday'],['03-20','Eid al-Fitr holiday'],['03-21','Eid al-Fitr holiday'],['03-22','Eid al-Fitr holiday'],['03-23','Eid al-Fitr holiday']]}},
 {country:'US',zones:['America/New_York','America/Los_Angeles'],scope:'U.S. federal calendar',source:'https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/',years:{
  '2026':[['06-19','Juneteenth','limited'],['07-03','Independence Day (observed)','limited'],['12-25','Christmas Day','limited']],
  '2027':[['06-18','Juneteenth (observed)','limited'],['07-05','Independence Day (observed)','limited'],['11-25','Thanksgiving Day','limited'],['12-24','Christmas Day (observed)','limited'],['12-31','New Year’s Day 2028 (observed)','limited']]}},
 {country:'MX',scope:'Mexico',source:'https://www.profedet.gob.mx/micrositio/index.php/dias-de-descanso',years:{
  '2026':[['01-01','New Year’s Day'],['02-02','Constitution Day (observed)','observed'],['03-16','Benito Juárez’s Birthday (observed)','observed'],['05-01','Labour Day'],['09-16','Independence Day'],['11-16','Revolution Day (observed)','observed'],['12-25','Christmas Day']],
  '2027':[['01-01','New Year’s Day'],['02-01','Constitution Day (observed)','observed'],['03-15','Benito Juárez’s Birthday (observed)','observed'],['05-01','Labour Day'],['09-16','Independence Day'],['11-15','Revolution Day (observed)','observed'],['12-25','Christmas Day']]}},
 {country:'AR',zones:['America/Argentina/Buenos_Aires','America/Buenos_Aires'],scope:'Argentina',source:'https://www.argentina.gob.ar/normativa/nacional/ley-27399-281835/texto',years:{
  '2026':[['12-25','Christmas Day']], '2027':[['12-25','Christmas Day']]}},
 {country:'AR',zones:['America/Argentina/Buenos_Aires','America/Buenos_Aires'],scope:'Argentina',source:'https://www.boletinoficial.gob.ar/detalleAviso/primera/348022/20260928',years:{
  '2026':[['11-09','Extraordinary national holiday']]}},
 {country:'AR',zones:['America/Argentina/Buenos_Aires','America/Buenos_Aires'],cities:['buenos aires'],scope:'Autonomous City of Buenos Aires (CABA)',source:'https://www.boletinoficial.gob.ar/detalleAviso/primera/348022/20260928',years:{
  '2026':[['11-10','Extraordinary CABA public holiday']]}},
];
const ukDivision=(key:string)=>['edinburgh','glasgow','aberdeen','dundee','inverness'].includes(key)?'scotland':
 ['belfast','derry','londonderry'].includes(key)?'northern-ireland':
 ['london','manchester','liverpool','birmingham','bristol','oxford','cambridge','cardiff','swansea','windsor'].includes(key)?'england-and-wales':null;
const ukZone=(zone:string)=>['Europe/London','GB','GB-Eire','Europe/Belfast'].includes(zone);
const franceCity=(key:string)=>['paris','lyon','marseille','nice','bordeaux','toulouse','nantes'].includes(key);
const nzZone=(zone:string)=>['Pacific/Auckland','NZ'].includes(zone);

// These year tables carry reviewed annual jurisdiction schedules, unlike
// the partial named-date profiles above. The current local holiday scope
// must be present, not merely a similar timezone or a national subset.
export function worldHolidayScheduleReviewed(city:HolidayCity,year:string){
 const key=cityKey(city);
 if(city.country==='GB'&&ukZone(city.zone)){
  const division=ukDivision(key);
  // Scottish local public holidays can vary by district. Edinburgh already
  // includes its local overlay; do not infer the same scope for another city.
  return Boolean(division&&ukHolidays[division]?.[year]?.length&&
   (division!=='scotland'||(key==='edinburgh'&&(year==='2026'||year==='2027'))));
 }
 if(city.country==='FR'&&city.zone==='Europe/Paris'&&franceCity(key))return Boolean(franceHolidays[year]?.length);
 // The national table has explicit anniversary-day overlays only here.
 return city.country==='NZ'&&nzZone(city.zone)&&(key==='auckland'||key==='wellington')&&(year==='2026'||year==='2027');
}
export function worldHolidays(city:HolidayCity,year:string){
 const key=cityKey(city);
 const result=asianHolidays(city,year).concat(profiles.filter(p=>p.country===city.country&&(!p.zones||p.zones.includes(city.zone))&&(!p.cities||p.cities.includes(key)))
  .flatMap(p=>{const source=typeof p.source==='string'?p.source:p.source[year];return source?holidayRows(year,p.years[year]??[],p.scope,source):[];}));
 if(city.country==='GB'&&ukZone(city.zone)){
  const division=ukDivision(key);
  if(division)result.push(...holidayRows(year,ukHolidays[division]?.[year]??[],{'england-and-wales':'England and Wales',scotland:'Scotland','northern-ireland':'Northern Ireland'}[division],'https://www.gov.uk/bank-holidays'));
  if(key==='edinburgh'&&(year==='2026'||year==='2027'))result.push(...holidayRows(year,year==='2026'?[['04-06','Easter Monday'],['09-21','September public holiday']]:[['03-29','Easter Monday'],['09-20','September public holiday']],'Edinburgh, Scotland','https://www.edinburgh.gov.uk/council-democracy/public-holidays'));
 }
 if(city.country==='FR'&&city.zone==='Europe/Paris'&&franceCity(key)){
  result.push(...holidayRows(year,franceHolidays[year]??[],'Metropolitan France','https://www.data.gouv.fr/datasets/jours-feries-en-france'));
 }
 if((year==='2026'||year==='2027')&&city.country==='NZ'&&nzZone(city.zone)){
  const nz='https://www.govt.nz/browse/work-and-tax/public-holidays-and-work/dates-for-public-holidays-and-anniversary-days/';
  const common:HolidaySeed[]=year==='2026'?
   [['01-01','New Year’s Day'],['01-02','Day after New Year’s Day'],['02-06','Waitangi Day'],['04-03','Good Friday'],['04-06','Easter Monday'],['04-25','Anzac Day'],['04-27','Anzac Day (observed)','observed','The Monday holiday generally applies if Saturday is not normally worked.'],['06-01','King’s Birthday'],['07-10','Matariki','public','The Māori New Year, marked by the rising of the Matariki star cluster.'],['10-26','Labour Day'],['12-25','Christmas Day'],['12-26','Boxing Day'],['12-28','Boxing Day (observed)','observed','The Monday holiday generally applies if Saturday is not normally worked.']]:
   [['01-01','New Year’s Day'],['01-02','Day after New Year’s Day'],['01-04','Day after New Year’s Day (observed)','observed','The Monday holiday generally applies if Saturday is not normally worked.'],['02-06','Waitangi Day'],['02-08','Waitangi Day (observed)','observed','The Monday holiday generally applies if Saturday is not normally worked.'],['03-26','Good Friday'],['03-29','Easter Monday'],['04-25','Anzac Day'],['04-26','Anzac Day (observed)','observed','The Monday holiday generally applies if Sunday is not normally worked.'],['06-07','King’s Birthday'],['06-25','Matariki','public','The Māori New Year, marked by the rising of the Matariki star cluster.'],['10-25','Labour Day'],['12-25','Christmas Day'],['12-26','Boxing Day'],['12-27','Christmas Day (observed)','observed','The Monday holiday generally applies if Saturday is not normally worked.'],['12-28','Boxing Day (observed)','observed','The Tuesday holiday generally applies if Sunday is not normally worked.']];
  result.push(...holidayRows(year,common,'New Zealand',nz));
  if(key==='auckland')result.push(...holidayRows(year,[[year==='2026'?'01-26':'02-01','Auckland Anniversary Day']],'Auckland, New Zealand',nz));
  if(key==='wellington')result.push(...holidayRows(year,[[year==='2026'?'01-19':'01-25','Wellington Anniversary Day']],'Wellington, New Zealand',nz));
 }
 return result;
}
