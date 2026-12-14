import test from 'node:test';
import assert from 'node:assert/strict';
import {buildEventSourceCoverage,eventAuditArgs,formatEventSourceCoverage} from '../scripts/audit-event-source-coverage.mts';

test('inventory uses provider eligibility and treats Jakarta tourism links separately',t=>{
 const fetch=t.mock.method(globalThis,'fetch',()=>{throw Error('offline source audit attempted a network call');});
 const report=buildEventSourceCoverage('2026-12-14');
 assert.equal(fetch.mock.callCount(),0);
 assert.ok(report.totals.sampledCountries>20);
 const jakarta=report.rows.find(row=>row.city==='Jakarta');
 assert.equal(jakarta?.country,'ID');
 assert.ok(jakarta?.directories.some(d=>d.status==='link-only-directory'&&d.url==='https://enjoy.jakarta.go.id/events'));
 assert.ok(jakarta?.plannedProviders.includes('Ticket Fairy'));
 assert.ok(!report.rows.some(row=>row.plannedProviders.includes('Ticketmaster')));
 const brisbane=report.rows.find(row=>row.city==='Brisbane');
 assert.ok(brisbane?.plannedProviders.includes('Brisbane City Council'));
 assert.equal(brisbane?.tier,'additional-source-planned');
 assert.ok(!report.linkOnlyGapCandidates.some(row=>row.city==='Brisbane'));
 assert.match(formatEventSourceCoverage(report),/not a claim of no events/);
 assert.deepEqual(report.countrySummary.map(row=>row.country),report.countries);
});

test('unidentified catalog country is not added to sampled country totals and audit is deterministic',()=>{
 const input=[{name:'Fixture city',zone:'UTC',country:'',lat:1,lng:1}];
 const first=buildEventSourceCoverage('2027-01-01',input);
 assert.deepEqual(first,buildEventSourceCoverage('2027-01-01',input));
 assert.equal(first.totals.sampledCities,1);
 assert.equal(first.totals.sampledCountries,0);
 assert.equal(first.totals.unresolvedCountry,1);
 assert.equal(first.rows[0].country,null);
 assert.equal(first.window.to,'2027-01-31');
});

test('CLI dates and output formats are checked',()=>{
 assert.deepEqual(eventAuditArgs(['--format','markdown','--start','2026-12-31']),{format:'markdown',start:'2026-12-31'});
 assert.throws(()=>eventAuditArgs(['--format','html']),/Usage/);
 assert.throws(()=>eventAuditArgs(['--start','2026-02-30']),/Expected/);
 assert.throws(()=>buildEventSourceCoverage('not a date'),/Expected/);
});
