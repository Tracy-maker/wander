import {test} from 'node:test';import assert from 'node:assert/strict';
import {emptyTrip,placeItem,eventItem,toggleSaved,addStop,removeSaved,moveStop,nearbyOrder,routeLink,sanitizeTrip,minorUnits,totalSpent,weatherPreference,weatherOrder} from '../src/utils/tripPlan.mjs';
const a=placeItem({id:'a',name:'Park',latitude:35.6,longitude:139.6,admission:'free'},'attraction'),b=placeItem({id:'b',name:'Cafe',latitude:35.61,longitude:139.61},'food'),c=eventItem({id:'c',title:'Concert',start:'2026-12-20',end:'2026-12-21',url:'https://example.com/event',cost:'paid'},{name:'Tokyo'}),day='2026-12-20';
test('favorites are unique and removal cleans day references',()=>{let t=toggleSaved(toggleSaved(emptyTrip(),a),b);t=addStop(addStop(t,day,a.id),day,b.id);assert.equal(addStop(t,day,b.id),t);assert.deepEqual(moveStop(t,day,b.id,-1).days[day],[b.id,a.id]);assert.deepEqual(removeSaved(t,a.id).days[day],[b.id]);assert.equal(sanitizeTrip(JSON.parse(JSON.stringify(t))).saved.length,2);});
test('events can only be added within their known date range',()=>{const t=toggleSaved(emptyTrip(),c);assert.equal(addStop(t,'2026-12-19',c.id),t);assert.equal(addStop(t,'2026-12-22',c.id),t);assert.deepEqual(addStop(t,day,c.id).days[day],[c.id]);});
test('route links preserve destination and sequence, no fabricated event coordinates',()=>{assert.equal(routeLink([a,c]),null);assert.equal(routeLink([a]),null);const u=new URL(routeLink([a,b]));assert.equal(u.searchParams.get('origin'),'35.6,139.6');assert.equal(u.searchParams.get('destination'),'35.61,139.61');assert.deepEqual(nearbyOrder([a,c,b]).map(x=>x.id),[a.id,b.id,c.id]);});
test('budget uses integer minor units and respects zero-decimal currencies',()=>{assert.equal(minorUnits('12.50','AUD'),1250);assert.equal(minorUnits('0.01','USD'),1);assert.equal(minorUnits('1500','JPY'),1500);assert.equal(minorUnits('12.50','JPY'),null);assert.equal(minorUnits('-5','AUD'),null);assert.equal(totalSpent({expenses:[{amount:10},{amount:20}]}),30);});
test('weather sorting uses known place categories without overriding free first',()=>{const rain=weatherPreference({current:{code:61},days:[{rain:80}]});assert.equal(rain,'indoor');const park={kind:'park',admission:'free'},museum={kind:'museum',admission:'paid'},freeMuseum={kind:'museum',admission:'free'};assert.deepEqual(weatherOrder([park,museum,freeMuseum],rain,true),[freeMuseum,park,museum]);assert.equal(weatherPreference(null),'neutral');});

test('saved event persists independently of future random recommendations',async()=>{
 const {recommendEvents}=await import('../src/utils/eventCities.mjs');
 const events=Array.from({length:20},(_,i)=>({id:'fixture:'+i,title:'Fixture '+i,start:day,end:day,url:'https://example.com/event/'+i,cost:'free'}));
 const selected=recommendEvents(events,'all',()=>0.99999)[0];
 const saved=toggleSaved(emptyTrip(),eventItem(selected,{name:'Dalian'}));
 const next=recommendEvents(events,'all',()=>0);
 assert.equal(next.some(e=>e.id===selected.id),false);
 assert.equal(sanitizeTrip(JSON.parse(JSON.stringify(saved))).saved[0].name,selected.title);
});
