import test from 'node:test';
import assert from 'node:assert/strict';
import {expenseAttribution,spendingReport,spendingReportDates} from '../src/utils/spendingReports.ts';
import type {SavedItinerary} from '../src/utils/pipItinerary.mjs';
import type {Expense} from '../src/utils/tripPlan.mjs';

const plan=(id:string,startDate:string,days:number):SavedItinerary=>({id,startDate,destination:id,name:id,budget:0,currency:'AUD',accommodation:'',transport:'',source:'manual',days:Array.from({length:days},(_,i)=>({id:'day-'+i,day:i+1,items:[]}))});
test('default links are date-based, with explicit everyday and advance links preserved',()=>{
 const one=plan('Osaka','2026-12-14',2),two=plan('Dalian','2026-12-15',4),plans=[one,two];
 assert.equal(expenseAttribution(plans,'2026-12-13',null).selection,'');
 assert.equal(expenseAttribution(plans,'2026-12-14',null).selection,'Osaka');
 assert.equal(expenseAttribution(plans,'2026-12-14','').selection,'');
 assert.equal(expenseAttribution(plans,'2026-12-15',null).needsChoice,true);
 assert.equal(expenseAttribution(plans,'2026-12-15','Osaka').needsChoice,false);
 assert.equal(expenseAttribution(plans,'2026-12-15','').needsChoice,false);
 assert.equal(expenseAttribution(plans,'2026-12-19','Dalian').selection,'Dalian');
 assert.equal(expenseAttribution(plans,'2026-12-14',null,false).needsChoice,true);
});
const row=(id:string,day:string,amount:number,currency:string,itineraryId?:string):Expense=>({id,day,amount,currency,itineraryId,name:id,category:'Food'});
test('weekly, monthly and trip reports are separate date/attribution filters, without currency mixing',()=>{
 const receipts=[row('outside','2026-12-27',300,'AUD'),row('week','2026-12-31',500,'AUD'),row('newyear','2027-01-01',200,'AUD'),
  row('trip','2027-01-01',400,'JPY','one'),row('advance','2026-12-09',1000,'JPY','one'),
  row('othertrip','2027-01-01',800,'JPY','two'),row('future','2027-01-03',900,'JPY','one'),row('trip','2027-01-01',400,'JPY','one')];
 const date='2027-01-02';
 const totals=(scope:Parameters<typeof spendingReport>[1])=>spendingReport(receipts,scope,date).totals.map(({currency,amount,count})=>[currency,amount,count]);
 assert.deepEqual(spendingReportDates('week',date),{start:'2026-12-28',end:'2027-01-03'});
 assert.deepEqual(spendingReportDates('month','2028-02-29'),{start:'2028-02-01',end:'2028-02-29'});
 assert.deepEqual(totals({period:'week',anchor:date}),[['AUD',700,2],['JPY',1200,2]]);
 assert.deepEqual(totals({period:'month',anchor:date}),[['AUD',200,1],['JPY',1200,2]]);
 assert.deepEqual(totals({period:'trip',id:'one'}),[['JPY',1400,2]]);
 assert.deepEqual(totals({period:'trip',id:''}),[]);
});
