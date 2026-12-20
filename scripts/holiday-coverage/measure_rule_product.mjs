// Read the same representative cohort and ISO denominator as export-baseline.mjs.
import {readFileSync} from 'node:fs';
import {agendaHolidayEstimates} from '../../src/utils/agendaHolidayEstimates.ts';

import {holidayRuleCalendar} from '../../src/utils/holidays/generatedRuleHolidayIndex.ts';

const baseline=JSON.parse(readFileSync(0,'utf8'));
if(baseline.schema!==1||!Array.isArray(baseline.rows)||!Array.isArray(baseline.countryRows))throw Error('Invalid baseline export');
const stats=baseline.years.map(year=>{
 const countryScopes=baseline.countryRows.filter(row=>row.year===year);
 const eligible=new Set(countryScopes.map(row=>row.country));
 if(eligible.size!==249)throw Error('Expected the 249-country/territory denominator');
 const reviewed=new Set();
 const estimated=new Set();
 const from=year+'-01-01',to=year+'-12-31';
 const samples=baseline.rows.filter(row=>row.year===year&&eligible.has(row.country));
 for(const row of samples){
  if(row.observations.length)reviewed.add(row.country);
  if(agendaHolidayEstimates({name:row.sample,country:row.country,zone:row.zone},from,to).length)estimated.add(row.country);
 }
 // Territories without an IANA city can still return a country-only estimate.
 for(const row of countryScopes)if(!samples.some(sample=>sample.country===row.country)){
  if(row.observations.length)reviewed.add(row.country);
  if(agendaHolidayEstimates({name:'',country:row.country,zone:''},from,to).length)estimated.add(row.country);
 }
 const onlyEstimated=[...estimated].filter(country=>!reviewed.has(country)).length;
 const availableRules=holidayRuleCalendar[year]??{};
 const ruleCountries=[...eligible].filter(country=>Object.hasOwn(availableRules,country));
 const unknown=[...eligible].filter(country=>!reviewed.has(country)&&!estimated.has(country)).sort();
 const regionalRuleCount=Object.keys(availableRules).filter(key=>key.includes('-')).length;
 return {year,eligible:eligible.size,reviewedOrExistingScope:reviewed.size,estimatedInAnyScope:estimated.size,
         newlyUsableAsEstimate:onlyEstimated,anyRecords:reviewed.size+onlyEstimated,
         noRecords:unknown.length,noRecordsCountries:unknown,ruleSourceCountryProfiles:ruleCountries.length,regionalRuleCount};
});
console.log(JSON.stringify({schema:1,method:baseline.sampleMethod,claim:'At least one displayed date, not data completeness, accuracy or hosted availability.',stats},null,2));
