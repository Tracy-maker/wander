import assert from 'node:assert/strict';
import {test} from 'node:test';
import {publicHolidays} from '../src/utils/publicHolidays.ts';
import {discoverEvents} from '../server/events/index.mts';
const city=(name:string,zone:string,country='AU')=>({name,zone,country});
const mel=city('Melbourne','Australia/Melbourne'),wa=city('Perth','Australia/Perth'),qld=city('Brisbane','Australia/Brisbane');
const act=city('Canberra','Australia/Sydney'),nsw=city('Sydney','Australia/Sydney'),nt=city('Darwin','Australia/Darwin'),sa=city('Adelaide','Australia/Adelaide'),tas=city('Hobart','Australia/Hobart');
const day=(c:ReturnType<typeof city>,date:string)=>publicHolidays(c,date,date);
test('Australian 2026 and 2027 Anzac days follow the eight local jurisdictions',()=>{
 for(const c of [mel,wa,qld,act,nsw,nt,sa,tas])assert.equal(day(c,'2026-04-25')[0]?.kind,'public',c.name);
 for(const c of [act,nsw,wa])assert.equal(day(c,'2026-04-27')[0]?.kind,'observed',c.name);
 for(const c of [mel,qld,nt,sa,tas])assert.equal(day(c,'2026-04-27').length,0,c.name);
 for(const c of [act,nsw,wa]){
  assert.equal(day(c,'2027-04-25').length,1,c.name);
  assert.equal(day(c,'2027-04-26')[0]?.kind,'observed',c.name);
 }
 for(const c of [qld,nt]){
  assert.equal(day(c,'2027-04-25')[0]?.kind,'commemoration',c.name);
  assert.equal(day(c,'2027-04-26')[0]?.kind,'observed',c.name);
 }
 for(const c of [mel,sa,tas]){
  assert.equal(day(c,'2027-04-25')[0]?.kind,'public',c.name);
  assert.equal(day(c,'2027-04-26').length,0,c.name);
 }
});
test('metro holidays do not spread by shared country or zone',()=>{
 assert.match(day(mel,'2026-11-03')[0]?.name,/Melbourne Cup/);
 assert.equal(day(city('Geelong','Australia/Melbourne'),'2026-11-03').length,0);
 assert.match(day(city('Geelong','Australia/Melbourne'),'2026-10-21')[0]?.name,/Geelong Cup/);
 assert.match(day(wa,'2027-09-27')[0]?.name,/Birthday/);
 assert.equal(day(city('Karratha','Australia/Perth'),'2027-09-27').length,0);
 assert.match(day(qld,'2027-08-11')[0]?.name,/Ekka/);
 assert.equal(day(city('Gold Coast','Australia/Brisbane'),'2027-08-11').length,0);
 assert.match(day(nt,'2027-07-23')[0]?.name,/Show Day/);
 assert.match(day(tas,'2027-10-21')[0]?.name,/Hobart Show/);
 assert.match(day(act,'2027-05-31')[0]?.name,/Reconciliation/);
 assert.equal(day(nsw,'2027-05-31').length,0);
 assert.equal(day(nsw,'2027-08-02').length,0,'bank-only holiday');
 assert.equal(day(mel,'2027-09-25').length,0,'unconfirmed AFL date');
});
test('scoped and part-day holidays include their limits',()=>{
 assert.deepEqual(day(qld,'2027-12-24').map(h=>[h.kind,h.detail]),[['part-day','Public holiday from 6 pm to midnight, local time.']]);
 assert.deepEqual(day(sa,'2026-12-31').map(h=>[h.kind,h.detail]),[['part-day','Public holiday from 7 pm to midnight, local time.']]);
 assert.equal(day(wa,'2026-12-31').length,0);
 assert.equal(day(tas,'2026-04-05').length,0);
 assert.equal(day(tas,'2027-03-28')[0]?.name,'Easter Sunday');
 assert.equal(day(tas,'2027-03-30')[0]?.kind,'limited');
 assert.equal(day(tas,'2026-12-26').length,0);
 assert.equal(day(tas,'2026-12-28')[0]?.kind,'observed');
});
test('official source fixtures remain separate across five regions',()=>{
 assert.equal(day(city('London','Europe/London','GB'),'2027-01-04').length,0);
 assert.equal(day(city('Edinburgh','Europe/London','GB'),'2027-01-04')[0]?.kind,'observed');
 assert.equal(day(city('Paris','Europe/Paris','FR'),'2027-08-16').length,0);
 assert.equal(day(city('Madrid','Europe/Madrid','ES'),'2027-08-16')[0]?.kind,'observed');
 assert.equal(day(city('Singapore','Asia/Singapore','SG'),'2027-02-08')[0]?.kind,'observed');
 assert.equal(day(city('Hong Kong','Asia/Hong_Kong','HK'),'2027-02-09')[0]?.kind,'observed');
 assert.equal(day(city('Dalian','Asia/Shanghai','CN'),'2027-02-05')[0]?.kind,'period');
 assert.equal(day(city('Dalian','Asia/Shanghai','CN'),'2027-02-14').length,0);
 assert.notEqual(day(city('Hong Kong','Asia/Hong_Kong','HK'),'2027-02-06')[0]?.kind,'period');
 assert.equal(day(city('Delhi','Asia/Kolkata','IN'),'2026-12-14')[0]?.kind,'limited');
 assert.equal(day(city('Mumbai','Asia/Kolkata','IN'),'2026-12-14').length,0);
 assert.equal(day(city('Nairobi','Africa/Nairobi','KE'),'2027-10-10').length,0);
 assert.equal(day(city('Nairobi','Africa/Nairobi','KE'),'2027-10-11')[0]?.kind,'observed');
 assert.equal(day(city('Mexico City','America/Mexico_City','MX'),'2027-09-16')[0]?.name,'Independence Day');
 assert.equal(day(city('New York','America/New_York','US'),'2027-07-05')[0]?.kind,'limited');
 assert.equal(day(city('Wellington','Pacific/Auckland','NZ'),'2027-02-01').length,0);
 assert.equal(day(city('Auckland','Pacific/Auckland','NZ'),'2027-02-01')[0]?.name,'Auckland Anniversary Day');
 assert.deepEqual(day(wa,'2028-09-27'),[]);
 assert.deepEqual(day(wa,'2027-02-31'),[]);
});
test('existing Events endpoint returns holidays separately, never as event counts',async t=>{
 t.mock.method(globalThis,'fetch',async(input:URL|string)=>{assert.match(String(input),/^https:\/\/www\.ticketfairy\.com\//);return Response.json({data:{events:[]}});});
 const result=await discoverEvents({city:'Perth',country:'AU',zone:'Australia/Perth',lat:-31.9523,lng:115.8613,from:'2027-04-25',to:'2027-04-26'});
 assert.deepEqual(result.events,[]);
 assert.deepEqual(result.holidays.map(h=>[h.day,h.kind]),[['2027-04-25','public'],['2027-04-26','observed']]);
 assert.equal(result.total,0);
});

test('Berlin and Rome show their verified December holidays, without weekend substitutions',()=>{
 const berlin=city('Berlin','Europe/Berlin','DE'),rome=city('Rome','Europe/Rome','IT'),florence=city('Florence','Europe/Rome','IT');
 for(const year of ['2026','2027']){
  const marks=(c:ReturnType<typeof city>)=>publicHolidays(c,year+'-12-24',year+'-12-28').map(x=>[x.day.slice(-2),x.name,x.kind]);
  assert.deepEqual(marks(berlin),[['25','Christmas Day','public'],['26','Second Day of Christmas','public']]);
  for(const c of [rome,florence])assert.deepEqual(marks(c),[['25','Christmas Day','public'],['26','Saint Stephen’s Day','public']]);
 }
 assert.equal(publicHolidays(berlin,'2027-01-01','2027-12-31').length,10);
 assert.equal(day(rome,'2027-06-29')[0]?.scope,'Rome, Italy');
 assert.deepEqual(day(florence,'2027-06-29'),[]);
});

test('South Africa uses the Saturday/Sunday distinction; selected Americas holiday gaps are filled with exact scope',()=>{
 const cape=city('Cape Town','Africa/Johannesburg','ZA');
 assert.equal(day(cape,'2026-04-03')[0]?.name,'Good Friday');
 assert.equal(day(cape,'2027-12-25')[0]?.kind,'public');
 assert.equal(day(cape,'2027-12-27')[0]?.kind,'observed');
 assert.deepEqual(day(cape,'2027-04-26'),[]);
 assert.deepEqual(day(cape,'2026-12-28'),[]);
 const toronto=city('Toronto','America/Toronto','CA'),montreal=city('Montréal','America/Toronto','CA');
 const brazil=city('São Paulo','America/Sao_Paulo','BR'),argentina=city('Buenos Aires','America/Argentina/Buenos_Aires','AR');
 for(const year of ['2026','2027']){
  for(const c of [toronto,montreal,brazil,argentina])assert.equal(day(c,year+'-12-25')[0]?.name,'Christmas Day');
  assert.equal(day(toronto,year+'-12-26')[0]?.scope,'Ontario, Canada');
  assert.deepEqual(day(montreal,year+'-12-26'),[]);
  assert.deepEqual(day(brazil,year+'-12-27'),[]);
 }
 assert.equal(day(toronto,'2026-12-28')[0]?.kind,'limited');
 assert.equal(day(argentina,'2026-11-09')[0]?.scope,'Argentina');
 assert.equal(day(argentina,'2026-11-10')[0]?.scope,'Autonomous City of Buenos Aires (CABA)');
});

test('Indonesia inherits the full national decree without depending on city names or time zones',()=>{
 const jakarta=city('Jakarta, Jakarta Special Capital Region, Indonesia','Asia/Jakarta','ID');
 const other=[city('Surabaya','Asia/Jakarta','ID'),city('Denpasar','Asia/Makassar','ID'),city('Jayapura','Asia/Jayapura','ID'),city('Indonesian city with no resolved zone','','ID')];
 const singapore=city('Singapore','Asia/Singapore','SG');
 const wrongCountry=city('Jakarta','Asia/Jakarta','SG');
 for(const [year,confirmed,provisional] of [['2026',17,0],['2027',15,3]] as const){
  const full=(c:ReturnType<typeof city>)=>publicHolidays(c,year+'-01-01',year+'-12-31');
  const results=full(jakarta);
  assert.equal(results.length,confirmed+provisional+8);
  assert.equal(new Set(results.map(h=>h.day)).size,results.length);
  assert.equal(results.filter(h=>h.kind==='public').length,confirmed);
  assert.equal(results.filter(h=>h.kind==='provisional-public').length,provisional);
  assert.equal(results.filter(h=>h.kind==='collective-leave').length,8);
  assert.ok(results.every(h=>h.scope==='Indonesia'&&h.source.includes('setneg.go.id')));
  for(const c of other)assert.deepEqual(full(c),results,c.name);
  const december=results.filter(h=>h.day.startsWith(year+'-12'));
  assert.deepEqual(december.map(h=>[h.day.slice(-2),h.kind]),year==='2026'?
   [['24','collective-leave'],['25','public']]:[['24','collective-leave'],['25','public'],['26','public']]);
  assert.match(december[0].detail,/not a public holiday/);
  for(const c of [singapore,wrongCountry])assert.ok(full(c).every(h=>h.scope!=='Indonesia'));
 }
 assert.equal(day(jakarta,'2026-03-21')[0]?.kind,'public');
 assert.equal(day(jakarta,'2026-05-27')[0]?.kind,'public');
 assert.match(day(jakarta,'2027-03-10')[0]?.detail,/subject to confirmation/);
 assert.equal(day(jakarta,'2027-05-17')[0]?.kind,'provisional-public');
});

test('reviewed Mexico national dates cover Oaxaca and Tijuana without leaking across borders or years',()=>{
 const mxCities=[city('Oaxaca','America/Mexico_City','MX'),city('Tijuana','America/Tijuana','MX')];
 for(const local of mxCities){
  assert.equal(day(local,'2026-12-25').find(row=>row.scope==='Mexico')?.name,'Christmas Day');
  assert.equal(day(local,'2027-09-16').find(row=>row.scope==='Mexico')?.name,'Independence Day');
  assert.equal(day(local,'2028-12-25').some(row=>row.scope==='Mexico'),false);
 }
 assert.equal(day(city('Tijuana','America/Tijuana','US'),'2026-12-25').some(row=>row.scope==='Mexico'),false);
});


test('verified Australian statewide holidays work with explicit subdivision metadata outside city aliases',()=>{
 const ballarat={...city('Ballarat','Australia/Melbourne'),holidaySubdivision:'AU-VIC'};
 assert.equal(day(ballarat,'2027-03-08')[0]?.scope,'Victoria');
 assert.deepEqual(day(ballarat,'2027-11-02'),[],'statewide metadata is not proof of a local Melbourne Cup date');
 const unknown={...ballarat,holidaySubdivision:'AU-ZZ'};
 assert.deepEqual(day(unknown,'2027-03-08'),[]);
 const conflicting={...mel,holidaySubdivision:'AU-NSW'};
 assert.deepEqual(day(conflicting,'2027-11-02'),[],'explicit conflicting metadata cannot disclose another locality’s holiday');
});

test('regional official holiday lookup shares the existing Events gateway without another upstream request',async()=>{
 const {createEventsService}=await import('../server/events/index.mts');
 let calls=0;
 const discover=createEventsService({plan:()=>[{name:'Fixture',run:async()=>{calls++;return []; }},{name:'Fixture2',run:async()=>{calls++;return []; }}]});
 const query={city:'Ballarat',country:'AU',zone:'Australia/Melbourne',lat:-37.56,lng:143.85,from:'2027-03-08',to:'2027-03-08'};
 const national=await discover(query);
 const regional=await discover({...query,holidaySubdivision:'AU-VIC'});
 assert.deepEqual(national.holidays,[]);
 assert.equal(regional.holidays[0]?.scope,'Victoria');
 assert.equal(calls,2);
});
