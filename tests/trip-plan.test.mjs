import {test} from 'node:test';import assert from 'node:assert/strict';
import {emptyTrip,placeItem,eventItem,toggleSaved,addStop,removeSaved,moveStop,nearbyOrder,routeLink,sanitizeTrip,minorUnits,totalSpent,weatherPreference,weatherOrder} from '../src/utils/tripPlan.mjs';
const a=placeItem({id:'a',name:'Park',latitude:35.6,longitude:139.6,admission:'free'},'attraction'),b=placeItem({id:'b',name:'Cafe',latitude:35.61,longitude:139.61},'food'),c=eventItem({id:'c',title:'Concert',start:'2026-12-20',end:'2026-12-21',url:'https://example.com/event',cost:'paid'},{name:'Tokyo'}),day='2026-12-20';
test('favorites are unique and removal cleans day references',()=>{let t=toggleSaved(toggleSaved(emptyTrip(),a),b);t=addStop(addStop(t,day,a.id),day,b.id);assert.equal(addStop(t,day,b.id),t);assert.deepEqual(moveStop(t,day,b.id,-1).days[day],[b.id,a.id]);assert.deepEqual(removeSaved(t,a.id).days[day],[b.id]);assert.equal(sanitizeTrip(JSON.parse(JSON.stringify(t))).saved.length,2);});
test('events can only be added within their known date range',()=>{const t=toggleSaved(emptyTrip(),c);assert.equal(addStop(t,'2026-12-19',c.id),t);assert.equal(addStop(t,'2026-12-22',c.id),t);assert.deepEqual(addStop(t,day,c.id).days[day],[c.id]);});
test('event favorites preserve confirmed listing dates and cannot fill gaps',()=>{
 const saved=eventItem({id:'weekend',title:'Weekend fair',start:'2026-12-18',end:'2026-12-20',
  listedDates:['2026-12-20','2026-12-18','2026-12-18','bad date']},{name:'Tokyo',country:'JP'});
 const trip=sanitizeTrip(toggleSaved(emptyTrip(),saved));
 assert.deepEqual(trip.saved[0].listedDates,['2026-12-18','2026-12-20']);
 assert.equal(addStop(trip,'2026-12-19',saved.id),trip);
 assert.deepEqual(addStop(trip,day,saved.id).days[day],[saved.id]);
});
test('route links preserve destination and sequence, no fabricated event coordinates',()=>{assert.equal(routeLink([a,c]),null);assert.equal(routeLink([a]),null);const u=new URL(routeLink([a,b]));assert.equal(u.searchParams.get('origin'),'35.6,139.6');assert.equal(u.searchParams.get('destination'),'35.61,139.61');assert.deepEqual(nearbyOrder([a,c,b]).map(x=>x.id),[a.id,b.id,c.id]);});
test('budget uses integer minor units and respects zero-decimal currencies',()=>{assert.equal(minorUnits('12.50','AUD'),1250);assert.equal(minorUnits('0.01','USD'),1);assert.equal(minorUnits('1500','JPY'),1500);assert.equal(minorUnits('12.50','JPY'),null);assert.equal(minorUnits('-5','AUD'),null);assert.equal(totalSpent({expenses:[{amount:10},{amount:20}]}),30);});
test('weather sorting uses known place categories without overriding free first',()=>{const rain=weatherPreference({current:{code:61},days:[{rain:80}]});assert.equal(rain,'indoor');const park={kind:'park',admission:'free'},museum={kind:'museum',admission:'paid'},freeMuseum={kind:'museum',admission:'free'};assert.deepEqual(weatherOrder([park,museum,freeMuseum],rain,true),[freeMuseum,park,museum]);assert.equal(weatherPreference(null),'neutral');});

test('legacy expenses and budgets retain original AUD when location changes to Japan',async()=>{const {budgetFor,changeTripCurrency,setCurrencyBudget,money}=await import('../src/utils/tripPlan.mjs');const {currencyForCountry,expenseName}=await import('../src/utils/tripCurrency.mjs');let t=sanitizeTrip({currency:'AUD',budget:10000,expenses:[{id:'lunch',name:'Lunch',amount:1250,category:'Food',day}]});assert.equal(t.expenses[0].currency,'AUD');assert.equal(budgetFor(t,'AUD'),10000);t=changeTripCurrency(t,currencyForCountry('JP'));t=setCurrencyBudget(t,'JPY',50000);t.expenses.push({id:'meal',name:expenseName('','Food'),amount:1500,currency:'JPY',category:'Food',day});t=sanitizeTrip(JSON.parse(JSON.stringify(t)));assert.equal(t.currency,'JPY');assert.equal(totalSpent(t,'JPY'),1500);assert.equal(totalSpent(t,'AUD'),1250);assert.equal(budgetFor(t,'AUD'),10000);assert.equal(budgetFor(t,'JPY'),50000);assert.match(money(1500,'JPY'),/1,500/);assert.equal(currencyForCountry('CN'),'CNY');assert.equal(currencyForCountry('IR'),'IRR');assert.equal(currencyForCountry('AU'),'AUD');assert.equal(expenseName('  ','Tickets'),'Entry ticket');assert.equal(expenseName('Sushi','Food'),'Sushi');assert.equal(minorUnits('1.234','KWD'),1234);});
test('location country is resolved from coordinates without an AI key',async()=>{const {tripLocation}=await import('../server/tripLocation.mjs');const d=await tripLocation({lat:35.68,lng:139.69},{},async url=>{assert.equal(new URL(url).searchParams.get('lat'),'35.680');return Response.json({features:[{properties:{countrycode:'JP'}}]});});assert.equal(d.currency,'JPY');assert.equal((await tripLocation({}, {'x-vercel-ip-country':'AU'})).currency,'AUD');assert.equal((await tripLocation({})).currency,null);});

test('monthly calendar preserves blank dates and groups daily totals by original currency',async()=>{const {monthCells,shiftMonth,shiftDay,spendingByDay,spendingForMonth}=await import('../src/utils/tripPlan.mjs');const t={currency:'AUD',expenses:[{day:'2026-12-06',currency:'AUD',amount:1250},{day:'2026-12-06',currency:'AUD',amount:750},{day:'2026-12-06',currency:'JPY',amount:1500},{day:'2026-11-30',currency:'AUD',amount:100}]};const cells=monthCells('2026-12');assert.equal(cells.length,35);assert.equal(cells[0],null);assert.equal(cells[1],'2026-12-01');assert.equal(cells.filter(Boolean).length,31);assert.equal(monthCells('2028-02').filter(Boolean).length,29);assert.equal(shiftMonth('2026-12',1),'2027-01');assert.equal(shiftDay('2026-12-01',-1),'2026-11-30');assert.deepEqual(spendingByDay(t)['2026-12-06'],{AUD:2000,JPY:1500});assert.equal(spendingByDay(t)['2026-12-05'],undefined);assert.deepEqual(spendingForMonth(t,'2026-12'),{AUD:2000,JPY:1500});});

import {amountError} from '../src/utils/tripPlan.mjs';
import {expenseTypeName} from '../src/utils/tripCurrency.mjs';
test('expense inputs reject text, negative and zero amounts and respect currency precision',()=>{for(const value of ['abc','-1','0','1.001',''])assert.ok(amountError(value,'AUD'));assert.ok(amountError('10.5','JPY'));assert.equal(amountError('12.50','AUD'),'');assert.equal(amountError('0','AUD',true),'');assert.equal(expenseTypeName('Food','Lunch'),'Lunch');assert.equal(expenseTypeName('Food',''),'Meal');assert.equal(expenseTypeName('Transport','Lunch'),'Transport');});

test('a manual currency selection survives reload without losing budgets in other currencies',()=>{const trip=sanitizeTrip({currency:'RUB',currencyManual:true,budgets:{RUB:10000,AUD:2400}});assert.equal(trip.currency,'RUB');assert.equal(trip.currencyManual,true);assert.deepEqual(trip.budgets,{RUB:10000,AUD:2400});});

test('IDR ledger units do not change when the browser currency default changes',async()=>{
 const {money,amountText}=await import('../src/utils/tripPlan.mjs');
 assert.equal(minorUnits('85000','IDR'),8500000);
 assert.equal(minorUnits('0.25','IDR'),25);
 assert.equal(amountText(8500125,'IDR'),'85001.25');
 assert.match(money(8500125,'IDR'),/85,001\.25/);
});
