import assert from 'node:assert/strict';
import {test} from 'node:test';
import {planEventSources,validateEvents} from '../server/events/providers.mts';
import {discoverEvents} from '../server/events/index.mts';

const range=(city:string,country:string,zone:string,lat:number,lng:number)=>validateEvents({city,country,zone,lat,lng,from:'2026-12-01',to:'2026-12-31'});
const selected=(input:ReturnType<typeof range>,key='')=>planEventSources(input,{TICKETMASTER_API_KEY:key},new Date('2026-12-18T05:00:00Z')).map(s=>s.name);
test('one registry plans the available providers without mixing countries or enabling a missing key',()=>{
 assert.deepEqual(selected(range('Melbourne','AU','Australia/Melbourne',-37.81,144.96)),['Reviewed organiser schedules','Ticket Fairy','Headliner','Live Music Locator']);
 assert.deepEqual(selected(range('Osaka','JP','Asia/Tokyo',34.69,135.5)),['Ticket Fairy','joino']);
 assert.deepEqual(selected(range('Singapore','SG','Asia/Singapore',1.3521,103.8198)),['Ticket Fairy','Come Alone / Meet & Mint']);
 assert.deepEqual(selected(range('Moscow','RU','Europe/Moscow',55.75,37.62)),['Ticket Fairy']);
 assert.deepEqual(selected(range('Tokyo','RU','Asia/Tokyo',35.68,139.69)),['Ticket Fairy']);
 assert.deepEqual(selected(range('Port Vila','VU','Pacific/Efate',-17.73,168.32),'  '),['Ticket Fairy']);
 assert.deepEqual(selected(range('Paris','FR','Europe/Paris',48.86,2.35),'server-only-fixture'),['Ticket Fairy'],'an old key alone is not authorization');
});
test('gateway rejects unsafe input before it could reach a data source',async()=>{
 await assert.rejects(discoverEvents({city:'Moscow',country:'RU',zone:'not-a-zone',lat:55.75,lng:37.62,from:'2026-12-01',to:'2026-12-31'}),{status:400});
});

test('all five catalogues use the same public provider plan and keep regional choices separate',async()=>{
 const {eventRegion,routeEventProviders}=await import('../server/events/regions.mts');
 assert.deepEqual(['KR','RU','KE','MX','NZ'].map(x=>eventRegion(x)),['asia','europe','africa','americas','oceania']);
 assert.equal(eventRegion(''),null);
 assert.ok(routeEventProviders('AQ').includes('ticket-fairy'));
 assert.deepEqual(selected(range('Brisbane','AU','Australia/Brisbane',-27.4698,153.0251)),['Ticket Fairy','Brisbane City Council']);
 assert.deepEqual(selected(range('Seoul','KR','Asia/Seoul',37.5665,126.978)),['Ticket Fairy','Come Alone / Meet & Mint']);
 assert.deepEqual(selected(range('Sydney','AU','Australia/Sydney',-33.87,151.21)),['Ticket Fairy']);
 const {searchEventCities}=await import('../src/utils/eventCities.mjs');
 const call=()=>assert.fail('Russian starter city names do not need network');
 assert.equal((await searchEventCities('莫斯科',undefined,call))[0]?.country,'RU');
 assert.equal((await searchEventCities('圣彼得堡',undefined,call))[0]?.name,'Saint Petersburg');
 assert.equal((await searchEventCities('Singapore',undefined,call)).length,1);
});

test('Brisbane dates, attribution, event links and status have narrow validators',async()=>{
 const {normalizeBrisbaneCouncil}=await import('../server/events/brisbane.mts');
 const r=range('Brisbane','AU','Australia/Brisbane',-27.4698,153.0251);
 const item={subject:'Public fixture',start_datetime:'2026-12-14T15:00:00Z',venue:'City fixture library',
  web_link:'https://www.brisbane.qld.gov.au/trumba?trumbaEmbed=view%3Devent%26eventid%3D194328697',geolocation:{lat:-27.4698,lon:153.0251},cost:'Free'};
 const out=normalizeBrisbaneCouncil({results:[item,{...item,status:'Cancelled'},{...item,status:'Booked out'},
  {...item,web_link:'https://example.com/?trumbaEmbed=eventid%3D785'}, {...item,geolocation:{lat:-33,lon:151}},
  {...item,start_datetime:'2027-01-01T14:00:00Z'}]},r);
 assert.equal(out.length,1);
 assert.equal(out[0].start,'2026-12-15');
 assert.equal(out[0].end,out[0].start);
 assert.equal(out[0].source,'Brisbane City Council');
 assert.equal(out[0].image,null);
 assert.deepEqual(normalizeBrisbaneCouncil({results:[item]},{...r,country:'NZ'}),[]);
});

test('Ticket Fairy anomalous year-long sales windows do not fill unrelated calendar days',async()=>{
 const {normalizeTicketFairy}=await import('../server/events/providers.mts');
 const r=range('Mexico City','MX','America/Mexico_City',19.4326,-99.1332);
 const row={displayName:'Fixture club',url:'https://example.com/event',venue:{city:'Mexico City',country:'mx'},
  startDate:'2026-10-09T22:00:00-06:00',endDate:'2027-10-10T05:00:00-06:00'};
 assert.deepEqual(normalizeTicketFairy({data:{events:[row]}},r),[]);
 const [normal]=normalizeTicketFairy({data:{events:[{...row,startDate:'2026-12-18T18:00:00-06:00',endDate:'2026-12-19T00:30:00-06:00'}]}},r);
 assert.deepEqual([normal.start,normal.end],['2026-12-18','2026-12-19']);
});

test('Perth multi-session listing does not imply activities on intervening days',async()=>{
 const {normalizeTicketFairy}=await import('../server/events/providers.mts');
 const {eventOccursOn}=await import('../src/utils/tripPlan.ts');
 const month=range('Perth','AU','Australia/Perth',-31.9523,115.8613);
 const rows={data:{events:[{displayName:'Friday fixture',url:'https://example.com/friday',venue:{city:'Perth',country:'AU'},
  startDate:'2026-12-18T21:00:00+08:00',endDate:'2026-12-25T23:00:00+08:00'}]}};
 const [listing]=normalizeTicketFairy(rows,month);
 assert.deepEqual(listing.listedDates,['2026-12-18']);
 assert.equal(eventOccursOn(listing,'2026-12-18'),true);
 assert.equal(eventOccursOn(listing,'2026-12-19'),false);
 assert.deepEqual(normalizeTicketFairy(rows,{...month,from:'2026-12-19',to:'2026-12-24'}),[]);
});

test('popular reviewed destinations do not need a live city search to reach Events',async()=>{
 const {searchEventCities}=await import('../src/utils/eventCities.mjs');
 for(const [query,name,country] of [['Hong Kong','Hong Kong','HK'],['香港','Hong Kong','HK'],['Canberra','Canberra','AU'],
  ['Nairobi','Nairobi','KE'],['Lagos','Lagos','NG'],['Johannesburg','Johannesburg','ZA']]){
  const cities=await searchEventCities(query,undefined,()=>Promise.reject(Error('No geocoder should be needed')));
  assert.deepEqual(cities.map(x=>[x.name,x.country]),[[name,country]]);
 }
});

test('Busan is searchable offline without borrowing Seoul and offers its official event calendar',async()=>{
 const {searchEventCities}=await import('../src/utils/eventCities.mjs');
 const {linkedLocalCalendar}=await import('../src/utils/regionalEventCalendars.ts');
 const noGeocoder=async()=>{throw new Error('No geocoder should be needed');};
 for(const query of ['Busan','Pusan','부산','부산광역시','釜山, 韩国','Busan, South Korea']){
  const cities=await searchEventCities(query,undefined,noGeocoder);
  assert.deepEqual(cities.map(city=>[city.name,city.country,city.zone]),[['Busan','KR','Asia/Seoul']]);
  assert.equal(linkedLocalCalendar(cities[0])?.url,'https://www.busan.go.kr/eng/bsevents/');
 }
 const [tokyo]=await searchEventCities('Tokyo, Japan',undefined,noGeocoder);
 assert.equal(tokyo.country,'JP');
 assert.equal(linkedLocalCalendar({...tokyo,name:'Tokyo, Japan'})?.url,'https://www.gotokyo.org/en/calendar/index.html');
 const mistaken=await searchEventCities('Busan, Japan',undefined,async url=>{
  assert.match(String(url),/countryCode=JP/);
  return Response.json({results:[]});
 });
 assert.deepEqual(mistaken,[]);
});

test('event adapters reject withdrawn and malformed listings and do not invent intermediate Headliner sessions',async()=>{
 const {normalizeTicketFairy,normalizeJoino,normalizeHeadliner,normalizeLiveMusic}=await import('../server/events/providers.mts');
 const r={point:{lat:-37.8136,lng:144.9631},from:'2026-12-06',to:'2027-01-05',city:'Melbourne',country:'AU',zone:'Australia/Melbourne'};
 const tf={url:'https://example.com/event',displayName:'Local event',startDate:'2026-12-10T18:00:00+11:00',venue:{city:'Melbourne',country:'AU',latitude:-37.81,longitude:144.96}};
 const tfRun=(...events:unknown[])=>normalizeTicketFairy({data:{events}},r);
 assert.equal(tfRun(tf).length,1);
 assert.deepEqual(tfRun({...tf,startDate:'2026-12-10T18:00:00'},{...tf,endDate:'2026-12-10T24:00:00+11:00'},{...tf,endDate:'2026-12-30T18:00:00+14:30'},{...tf,eventStatus:'https://schema.org/EventCancelled'}),[]);
 const joino={id:'j',title:'Gallery',start_date:'2026-12-10',location_name:'Gallery',official_url:'https://example.com/j'};
 assert.equal(normalizeJoino({events:[joino,{...joino,id:'cancel',status:'postponed'},{...joino,id:'clock',start_date:'2026-12-10T24:00:00Z'}]},r).length,1);
 const h={id:'h',title:'Show',starts_on:'2026-12-10',ends_on:'2026-12-15',status:'scheduled',url:'https://example.com/h',venue:{name:'Hall',lat:-37.81,lng:144.96}};
 assert.deepEqual(normalizeHeadliner({events:[h]},r)[0].listedDates,['2026-12-10']);
 assert.deepEqual(normalizeHeadliner({events:[h]},{...r,from:'2026-12-11'}),[]);
 const music={id:'music',name:'Jazz',date:'2026-12-10',status:'confirmed',short_url:'https://example.com/m',venue:{name:'Hall',latitude:-37.81,longitude:144.96},prices:[null,{amount:'10'}]};
 assert.equal(normalizeLiveMusic([null,music],r)[0].price,'AUD 10.00');
});


test('global Ticket Fairy normalization requires country evidence for a name-only venue',async()=>{
 const {normalizeTicketFairy}=await import('../server/events/providers.mts');
 const r=range('Paris','FR','Europe/Paris',48.85,2.35);
 const row={displayName:'Fixture concert',url:'https://example.test/event',startDate:'2026-12-18T21:00:00+01:00'};
 const result=normalizeTicketFairy({data:{events:[
  {...row,venue:{city:'Paris'}},
  {...row,venue:{city:'Paris',country:'US'}},
  {...row,venue:{city:'Paris',country:'fr'}},
  {...row,venue:{city:'Another suburb',latitude:48.85,longitude:2.34}},
  {...row,venue:{city:'Paris',country:'FR',latitude:33.66,longitude:-95.55}},
 ]}},r);
 assert.equal(result.length,2,'the matching city/country and nearby coordinate remain valid');
});

test('Headliner cap and explicit continuation are incomplete, not successful complete coverage',async t=>{
 const r=range('Melbourne','AU','Australia/Melbourne',-37.81,144.96);
 const row={id:'h',title:'Fixture show',starts_on:'2026-12-20',status:'scheduled',url:'https://example.test/h',venue:{name:'Hall',lat:-37.81,lng:144.96}};
 let value:unknown={events:Array.from({length:200},(_,i)=>({...row,id:'h'+i}))};
 const fetch=t.mock.method(globalThis,'fetch',async(input:URL|string)=>{
  const url=new URL(String(input));
  assert.equal(url.origin,'https://headliner.guide');
  assert.equal(url.searchParams.get('limit'),'200');
  return Response.json(value);
 });
 const source=planEventSources(r,{}).find(x=>x.name==='Headliner')!;
 const capped=await source.run();assert.ok(!Array.isArray(capped));assert.equal(capped.truncated,true);
 value={events:[row],next:'/api/feeds/v1/headliner-melbourne/events.json?page=2'};
 const continued=await source.run();assert.ok(!Array.isArray(continued));assert.equal(continued.truncated,true);
 value={events:[row]};
 const bounded=await source.run();assert.ok(!Array.isArray(bounded));assert.equal(bounded.truncated,false);
 assert.equal(fetch.mock.callCount(),3,'no extra pages or new provider calls');
});

test('reviewed link-only directories retain country/organizer scope and never activate event jobs', async()=>{
 const {linkedLocalCalendar}=await import('../src/utils/regionalEventCalendars.ts');
 const {planEventSources,validateEvents}=await import('../server/events/providers.mts');
 const cities:[
  string,string,string,number,number,string,RegExp
 ][]=[
  ['Shenzhen','CN','Asia/Shanghai',22.5431,114.0579,'https://www.sz.gov.cn/en_szgov/aboutsz/whatson/',/Shenzhen Government/],
  ['Helsinki','FI','Europe/Helsinki',60.1695,24.9355,'https://www.hel.fi/en/culture-and-leisure/events-and-hobbies',/City of Helsinki/],
  ['Los Angeles','US','America/Los_Angeles',34.0522,-118.2437,'https://www.discoverlosangeles.com/events',/Discover Los Angeles/],
  ['Kathmandu','NP','Asia/Kathmandu',27.7172,85.324,'https://ntb.gov.np/en/event-search',/nationwide/],
  ['Lima','PE','America/Lima',-12.0464,-77.0428,'https://eventos.bnp.gob.pe/externo/inicio',/organizer only/],
  ['Dar es Salaam','TZ','Africa/Dar_es_Salaam',-6.7924,39.2083,'https://www.nmt.go.tz/events',/organizer only/],
 ];
 for(const [name,country,zone,lat,lng,url,label] of cities){
  const directory=linkedLocalCalendar({name,country});
  assert.equal(directory?.url,url);
  assert.match(directory?.label??'',label);
  assert.equal(linkedLocalCalendar({name,country:'ZZ'}),undefined);
  const range=validateEvents({city:name,country,zone,lat,lng,from:'2026-12-24',to:'2027-01-23'});
  assert.deepEqual(planEventSources(range,{},new Date('2026-12-24T09:13:00Z')).map(x=>x.name),['Ticket Fairy']);
 }
});
