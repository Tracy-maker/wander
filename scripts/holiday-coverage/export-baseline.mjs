#!/usr/bin/env node
// Read the application calendar directly, without calling any city or holiday API.
import { readFileSync } from 'node:fs';
import { EVENT_CITIES, normalizeEventCity } from '../../src/utils/eventCities.ts';
import { publicHolidays } from '../../src/utils/publicHolidays.ts';

const args = process.argv.slice(2);
const years = [...new Set(args)].sort();
if (!years.length || years.some(y => !/^20\d\d$/.test(y))) throw Error('Provide one or more four-digit years in 2000–2099.');
const catalog = EVENT_CITIES.map(normalizeEventCity).filter(c => c?.country);
const iana = readFileSync(process.env.HOLIDAY_ZONE_TAB || '/usr/share/zoneinfo/zone.tab','utf8').split('\n')
 .filter(line => line && !line.startsWith('#')).map(line => {
  const [country,,zone] = line.split('\t');
  return {country, zone, name:zone?.split('/').at(-1).replaceAll('_',' ')};
 }).filter(c => /^[A-Z]{2}$/.test(c.country) && c.name);
if (!iana.length) throw Error('IANA zone.tab contains no country/zone rows.');
const priority = [
 ['Jakarta','ID','Asia/Jakarta'],['Surabaya','ID','Asia/Jakarta'],['Denpasar','ID','Asia/Makassar'],
 ['Edinburgh','GB','Europe/London'],['Belfast','GB','Europe/Belfast'],['Montréal','CA','America/Toronto'],
].map(([name,country,zone]) => ({name,country,zone}));
const samples = [...new Map([...iana,...catalog,...priority]
 .map(c => [[c.country,c.name.normalize('NFKC').toLowerCase(),c.zone].join('|'),c])).values()];
const rows = [];
for (const year of years) {
 for (const {name,country,zone} of samples) {
  const entries = publicHolidays({name,country,zone}, year+'-01-01', year+'-12-31');
  const days = [...new Set(entries.filter(h => ['public','observed','period'].includes(h.kind)).map(h => h.day))].sort();
  const observations = entries.map(({day,name,kind,scope,source}) => ({date:day,name,kind,scope,source}));
  rows.push({country,year:Number(year),sample:name,zone,days,observations});
 }
}
// Probe the real selector without city or timezone hints: it proves only
// country-only app output, not complete national or subdivision coverage.
const codes = readFileSync(process.env.HOLIDAY_ISO_TAB || '/usr/share/zoneinfo/iso3166.tab','utf8').split('\n')
 .filter(line => line && !line.startsWith('#')).map(line => line.split('\t')[0])
 .filter(code => /^[A-Z]{2}$/.test(code)).sort();
if (!codes.length) throw Error('IANA iso3166.tab contains no ISO country codes.');
const countryRows = years.flatMap(year => codes.map(country => ({
 country,year:Number(year),
 observations:publicHolidays({name:'',country,zone:''},year+'-01-01',year+'-12-31')
  .map(({day,name,kind,scope,source})=>({date:day,name,kind,scope,source})),
})));
console.log(JSON.stringify({schema:1,years:years.map(Number),sampleMethod:'IANA zone.tab + app city catalog + explicit probes',rows,countryRows}));
