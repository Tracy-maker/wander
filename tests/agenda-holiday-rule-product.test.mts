import {agendaHolidayEstimates} from '../src/utils/agendaHolidayEstimates.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import {publicHolidays} from '../src/utils/publicHolidays.ts';
import {holidayRuleEstimatesForYear} from '../src/utils/holidays/ruleEstimates.ts';
import {createEventsService} from '../server/events/index.mts';

test('a national holiday estimate becomes usable without pretending it is a verified holiday',async()=>{
 const city={country:'PY',zone:'America/Asuncion',name:'Asunción'};
 const from='2026-05-15',to=from;
 assert.deepEqual(publicHolidays(city,from,to),[]);
 const ruleRows=agendaHolidayEstimates(city,from,to);
 assert.equal(ruleRows.length,1);
 assert.equal(ruleRows[0].kind,'rule-estimate');
 assert.match(ruleRows[0].name,/Independencia Nacional/i);
 assert.match(ruleRows[0].scope,/national rules/i);
 assert.match(ruleRows[0].source,/\/v0\.110$/);
 const service=createEventsService({plan:()=>[{name:'Fixture event source',run:async()=>[]}]});
 const result=await service({city:city.name,country:city.country,zone:city.zone,lat:'-25.28',lng:'-57.64',from,to});
 assert.deepEqual(result.holidays,[]);
 assert.deepEqual(result.holidayEstimates,ruleRows);
});

test('reviewed UK holidays remain authoritative; unsupported years and invalid dates stay unknown',()=>{
 const city={country:'GB',zone:'Europe/London',name:'London'};
 assert.equal(publicHolidays(city,'2028-01-03','2028-01-03')[0]?.kind,'observed');
 assert.deepEqual(agendaHolidayEstimates(city,'2028-01-01','2028-12-31'),[]);
 assert.deepEqual(agendaHolidayEstimates(city,'2035-01-01','2035-12-31'),[]);
 assert.deepEqual(agendaHolidayEstimates(city,'2030-02-29','2030-03-01'),[]);
});

test('an explicit matching subdivision can override a country rule, never city name or timezone guessing',()=>{
 const base={country:'DE',zone:'Europe/Berlin',name:'Berlin'};
 const day='2030-03-08';
 assert.equal(holidayRuleEstimatesForYear(base,'2030').some(row=>row.day===day),false);
 const regional=holidayRuleEstimatesForYear({...base,holidaySubdivision:'DE-BE'},'2030').find(row=>row.day===day);
 assert.ok(regional);
 assert.match(regional.scope,/DE-BE/);
 assert.equal(holidayRuleEstimatesForYear({...base,holidaySubdivision:'AU-NSW'},'2030').some(row=>row.day===day),false);
});

test('cross-year substitute dates retain their civil date; January does not get December’s marker',()=>{
 const city={country:'US',zone:'America/New_York',name:'New York'};
 const previousYear=holidayRuleEstimatesForYear(city,'2027');
 assert.ok(previousYear.some(row=>row.day==='2027-12-31'&&/New Year.+observed/i.test(row.name)));
 assert.equal(holidayRuleEstimatesForYear(city,'2028').some(row=>row.day==='2027-12-31'),false);
 const estimates=agendaHolidayEstimates({country:'PY',zone:'America/Asuncion',name:'Asunción'},'2027-12-30','2028-01-02');
 assert.deepEqual(estimates.map(row=>row.day),['2028-01-01']);
});

test('changing holiday subdivision uses the same fetched event batches',async()=>{
 let calls=0;
 const settle=async()=>{calls++;return [];};
 const discover=createEventsService({plan:()=>[{name:'A',run:settle},{name:'B',run:settle}]});
 const city={city:'Berlin',country:'DE',zone:'Europe/Berlin',lat:52.52,lng:13.405,from:'2030-03-08',to:'2030-03-08'};
 const national=await discover(city);
 const regional=await discover({...city,holidaySubdivision:'DE-BE'});
 assert.deepEqual(national.holidayEstimates,[]);
 assert.equal(regional.holidayEstimates.length,1);
 assert.equal(calls,2,'the subdivision affects the offline calculation, not reuse of each upstream Events batch');
});

test('Agenda uses only country-scoped named administrative metadata from city search',async()=>{
 const {searchEventCities,normalizeEventCity}=await import('../src/utils/eventCities.ts');
 const {holidaySubdivisionForAdmin1}=await import('../src/utils/holidays/holidaySubdivision.ts');
 const fake=(async()=>Response.json({results:[{name:'Augsburg',admin1:'Bayern',country:'Germany',country_code:'DE',
  latitude:48.371,longitude:10.898,timezone:'Europe/Berlin'}]})) as typeof fetch;
 const [city]=await searchEventCities('Augsburg',undefined,fake);
 assert.equal(city.holidaySubdivision,'DE-BY');
 assert.equal(normalizeEventCity(JSON.parse(JSON.stringify(city)))?.holidaySubdivision,'DE-BY');
 assert.equal(holidaySubdivisionForAdmin1('CA','Québec'),'CA-QC');
 assert.equal(holidaySubdivisionForAdmin1('AU','Western Australia'),'AU-WA');
 assert.equal(holidaySubdivisionForAdmin1('AU','Bayern'),undefined);
 assert.equal(holidaySubdivisionForAdmin1('DE','Bayern, Germany'),undefined);
 assert.equal(normalizeEventCity({...city,holidaySubdivision:'US-CA'})?.holidaySubdivision,undefined);
 const from='2030-11-01';
 assert.match(agendaHolidayEstimates(city,from,from)[0]?.scope??'',/DE-BY/);
 assert.equal(agendaHolidayEstimates({...city,holidaySubdivision:undefined},from,from).length,0);
});
