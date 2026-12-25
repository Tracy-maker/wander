import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createTicketmasterAdmission} from '../server/events/ticketmaster-admission.mts';
import {ProviderHttpFailure} from '../server/provider-reliability.mjs';
const env={TICKETMASTER_QUOTA_EXCLUSIVE_FREE_CONFIRMED:'true',TICKETMASTER_VERIFIED_FREE_DAILY_REQUESTS:'5000',TICKETMASTER_VERIFIED_REDIS_DAILY_COMMAND_BUDGET:'1000',
 TICKETMASTER_QUOTA_ACCOUNT:'fixture',GEOAPIFY_QUOTA_REDIS_URL:'https://fixture.upstash.io',
 GEOAPIFY_QUOTA_REDIS_TOKEN:'fixture-secret-not-real'};
test('Ticketmaster requires explicit exclusive free entitlement and valid existing Redis configuration',()=>{
 for(const patch of [{TICKETMASTER_QUOTA_EXCLUSIVE_FREE_CONFIRMED:'false'},{TICKETMASTER_VERIFIED_FREE_DAILY_REQUESTS:'10000'},
  {TICKETMASTER_VERIFIED_REDIS_DAILY_COMMAND_BUDGET:''},{TICKETMASTER_VERIFIED_REDIS_DAILY_COMMAND_BUDGET:'1001'},
  {GEOAPIFY_QUOTA_REDIS_URL:'http://127.0.0.1'},{GEOAPIFY_QUOTA_REDIS_URL:'https://fixture.upstash.io/path'},{GEOAPIFY_QUOTA_REDIS_TOKEN:''}])
  assert.equal(createTicketmasterAdmission({...env,...patch}),null);
});
test('one shared bounded reservation per attempt; no route-ledger changes, no retry, discriminate actual local quota',async()=>{
 const outcomes=[1,2,3,0] as const;let i=0;const calls:string[][]=[];
 const mock=(async(input,opts)=>{
  assert.equal(String(input),'https://fixture.upstash.io/');
  assert.equal(opts?.redirect,'error');
  const command=JSON.parse(String(opts?.body));calls.push(command);
  assert.equal(command[0],'EVAL');assert.equal(command[2],2);
  assert.equal(command[3],'{wanderwhiz:ticketmaster:fixture}:state:v1');assert.equal(command[4],'{wanderwhiz:ticketmaster:fixture}:requests:v1');
  assert.equal(command[5],'55');return Response.json({result:outcomes[i++]});
 }) as typeof fetch;
 const one=createTicketmasterAdmission(env,mock)!,two=createTicketmasterAdmission(env,mock)!;
 await one();
 await assert.rejects(two(),(e:unknown)=>e instanceof ProviderHttpFailure&&e.status===429&&!e.quotaExhausted);
 await assert.rejects(one(),(e:unknown)=>e instanceof ProviderHttpFailure&&e.status===429&&e.quotaExhausted);
 await assert.rejects(two(),{status:503});
 assert.equal(calls.length,4);assert.equal(new Set(calls.map(c=>c[6])).size,4);
});
test('ambiguous Redis transport failure cannot authorize an upstream call',async()=>{
 let calls=0;const reserve=createTicketmasterAdmission(env,async()=>{calls++;throw Error('timeout');})!;
 await assert.rejects(reserve(),{status:503});assert.equal(calls,1);
});

test('contradictory or oversized receipt cannot authorize an events provider call',async()=>{
 for(const value of [{result:1,error:'synthetic error'},{result:1,padding:'x'.repeat(8192)},{result:'1'}]){
  const reserve=createTicketmasterAdmission(env,async()=>Response.json(value))!;
  await assert.rejects(reserve(),{status:503});
 }
});
