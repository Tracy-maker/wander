import assert from 'node:assert/strict';
import test from 'node:test';
import {createEventsService} from '../server/events/index.mts';
import {planEventSources,normalizeTicketmasterEvent,validateEvents,ticketmasterCountrySupported} from '../server/events/providers.mts';

const query={city:'Melbourne',country:'AU',lat:-37.8136,lng:144.9631,zone:'Australia/Melbourne',from:'2026-12-16',to:'2026-12-31'};
const fixture=(n:number)=>({id:'fixture-'+n,name:'Fixture title '+n,url:'https://www.ticketmaster.com/event/fixture-'+n,dates:{start:{localDate:'2026-12-17'}},_embedded:{venues:[{name:'Fixture venue',city:{name:'Melbourne'},country:{countryCode:'AU'}}]}});
const env={TICKETMASTER_API_KEY:'fixture',TICKETMASTER_QUOTA_EXCLUSIVE_FREE_CONFIRMED:'true',
 TICKETMASTER_VERIFIED_FREE_DAILY_REQUESTS:'5000',TICKETMASTER_VERIFIED_REDIS_DAILY_COMMAND_BUDGET:'1000',TICKETMASTER_QUOTA_ACCOUNT:'fixture-account',
 GEOAPIFY_QUOTA_REDIS_URL:'https://fixture.upstash.io/',GEOAPIFY_QUOTA_REDIS_TOKEN:'fixture-not-real-secret'};
const discover=()=>createEventsService({plan:r=>planEventSources(r,env).filter(j=>j.name==='Ticketmaster')});
// Separate Redis admission and supplier fixtures. Count actual supplier calls
// only, and never let the test make network requests.
function provider(t:any,fn:(input:RequestInfo|URL)=>Promise<Response>){
 let calls=0, handler=fn,admissions=0;
 t.mock.method(globalThis,'fetch',async(input:RequestInfo|URL,options?:RequestInit)=>{
  if(new URL(String(input)).hostname==='fixture.upstash.io'){
   admissions++; const [cmd,script,n,state,log,ceiling]=JSON.parse(String(options?.body));
   assert.equal(cmd,'EVAL');assert.equal(n,2);assert.match(state,/ticketmaster:fixture-account/);
   assert.match(log,/requests:v1$/);assert.equal(ceiling,'55');
   return Response.json({result:1});
  }
  calls++;return handler(input);
 });
 return {mock:{callCount:()=>calls,mockImplementation:(v:typeof fn)=>{handler=v;},admissions:()=>admissions}};
}

test('existing Ticketmaster adapter returns 100 rather than 40 available distinct listings without paging',async t=>{
 const events=Array.from({length:100},(_,i)=>fixture(i));
 const fetch=provider(t,async (input:RequestInfo|URL)=>{
  const url=new URL(String(input));
  assert.equal(url.origin,'https://app.ticketmaster.com');
  assert.equal(url.searchParams.get('size'),'100');
  assert.equal(url.searchParams.has('latlong'),false);
  assert.equal(url.searchParams.get('countryCode'),'AU');
  assert.match(url.searchParams.get('geoPoint')||'',/^r1r0[0-9a-z]{3}$/);
  return Response.json({_embedded:{events},page:{totalPages:2,totalElements:161},_links:{next:{href:'/next'}}});
 });
 const result=await discover()(query);
 assert.equal(fetch.mock.callCount(),1);
 assert.equal(result.events.length,100);
 assert.equal(result.truncated,true);
});

test('Ticketmaster distinguishes a genuinely empty page from failure, with no retry',async t=>{
 const fetch=provider(t,async ()=>Response.json({page:{totalPages:0,totalElements:0}}));
 const done=await discover()(query);
 assert.equal(done.events.length,0);
 assert.equal(done.truncated,false);
 fetch.mock.mockImplementation(async ()=>new Response('',{status:503}));
 await assert.rejects(discover()(query));
 assert.equal(fetch.mock.callCount(),2);
});


test('Ticketmaster rejects a mismatched country or out-of-radius geocoded venue but preserves country-and-city-proven missing venue coordinates',async t=>{
 const outside={...fixture(1),_embedded:{venues:[{name:'Known far venue',country:{countryCode:'AU'},location:{latitude:'-33.87',longitude:'151.21'}}]}};
 const across={...fixture(2),_embedded:{venues:[{name:'Wrong country',country:{countryCode:'NZ'}}]}};
 const correct={...fixture(3),priceRanges:[{min:-1,currency:'AUD'}]};
 const fetch=provider(t,async()=>Response.json({_embedded:{events:[outside,across,correct]},page:{totalElements:3,totalPages:1}}));
 const result=await discover()(query);
 assert.equal(fetch.mock.callCount(),1);
 assert.equal(result.truncated,false);
 assert.deepEqual(result.events.map(x=>[x.id,x.cost]),[['tm:fixture-3','unknown']]);
});

test('only an explicit exhausted provider allowance is labeled quota, and holidays remain available',async t=>{
 const fetch=provider(t,async ()=>new Response('',{status:429}));
 await assert.rejects(discover()(query),{status:429,message:'Event sources are temporarily rate limited.'});
 fetch.mock.mockImplementation(async ()=>new Response('',{status:429,headers:{'Rate-Limit-Available':'0'}}));
 const result=await discover()({...query,from:'2026-12-24',to:'2026-12-31'});
 assert.equal(result.quotaLimited,true);
 assert.equal(result.partial,true);
 assert.deepEqual(result.events,[]);
 assert.ok(result.holidays.some(holiday=>holiday.name==='Christmas Day'));
 assert.equal(fetch.mock.callCount(),2);
});


test('Ticketmaster error-shaped or incomplete response is not a valid empty page',async t=>{
 let payload:unknown={errors:[{code:'NOT_AUTHORIZED'}]};
 const fetch=provider(t,async()=>Response.json(payload));
 await assert.rejects(discover()(query),{status:503});
 payload={page:{totalElements:10}};
 await assert.rejects(discover()(query),{status:503});
 payload={page:{totalElements:0}};
 const result=await discover()(query);
 assert.deepEqual(result.events,[]);
 assert.equal(fetch.mock.callCount(),3);
});

test('Ticketmaster country capability and plausible city evidence are both required',()=>{
 const r=validateEvents(query);
 assert.equal(ticketmasterCountrySupported('CN'),true);
 assert.equal(ticketmasterCountrySupported('RU'),true);
 assert.equal(ticketmasterCountrySupported('EG'),false);
 assert.equal(planEventSources({...r,country:'EG'},env).some(x=>x.name==='Ticketmaster'),false);
 assert.equal(planEventSources(r,{TICKETMASTER_API_KEY:'fixture'}).some(x=>x.name==='Ticketmaster'),false);
 const bad={...fixture(1),_embedded:{venues:[{name:'Unknown venue'}]}};
 assert.deepEqual(normalizeTicketmasterEvent(bad,r),[]);
});
test('Ticketmaster preserves local overnight dates and never invents recurring dates or zero prices',()=>{
 const r=validateEvents({...query,from:'2026-12-18',to:'2026-12-18'});
 const night={...fixture(1),dates:{start:{localDate:'2026-12-17',localTime:'23:30:00',dateTime:'2026-12-17T12:30:00Z'},end:{localDate:'2026-12-18',localTime:'01:00:00',dateTime:'2026-12-17T14:00:00Z'}},priceRanges:[{min:0}]};
 const overnight=normalizeTicketmasterEvent(night,r)[0];
 assert.deepEqual([overnight.start,overnight.end,overnight.localStartTime,overnight.localEndTime,overnight.cost],['2026-12-17','2026-12-18','23:30','01:00','unknown']);
 assert.deepEqual(normalizeTicketmasterEvent({...night,dates:{...night.dates,end:{localDate:'2026-12-28',localTime:'01:00:00'}}},r),[]);
 assert.deepEqual(normalizeTicketmasterEvent({...night,dates:{...night.dates,start:{...night.dates.start,dateTBD:true}}},r),[]);
});
test('primary uses one commissioned request; complements on empty/partial/failure, keeps regional sources',async()=>{
 const row=normalizeTicketmasterEvent(fixture(1),validateEvents(query))[0];
 for(const scenario of ['good','empty','partial','failed','disabled']){
  const calls:string[]=[];
  const job=(name:string,run:()=>any)=>({name,run:async()=>{calls.push(name);return run();}});
  const primary=job('Ticketmaster',()=>{if(scenario==='failed')throw Error('provider outage');return {events:scenario==='empty'?[]:[row],partial:scenario==='partial'};});
  const complement=job('Ticket Fairy',()=>[{...row,id:'tf:sample',title:'Complement',source:'Ticket Fairy'}]);
  const regional=job('Regional source',()=>[{...row,id:'regional:sample',title:'Regional sample',source:'Regional source'}]);
  const discover=createEventsService({plan:()=>scenario==='disabled'?[complement,regional]:[complement,regional,primary]});
  const result=await discover(query);
  assert.ok(result.events.some(row=>row.source==='Regional source'));
  assert.equal(calls.includes('Ticket Fairy'),scenario!=='good');
  if(scenario==='good'){assert.equal(result.limitedScope,true);assert.equal(result.partial,false);assert.equal(result.sources.includes('Ticket Fairy'),false);}
  if(scenario==='failed')assert.equal(result.partial,true);
 }
});
