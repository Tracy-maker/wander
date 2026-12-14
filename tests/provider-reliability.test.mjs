import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProviderCircuit, providerJson, ProviderCoolingDown} from '../server/provider-reliability.mjs';

test('a transient circuit opens, guards one recovery request and isolates other provider origins', async () => {
  let now = 0, calls = 0;
  const {run} = createProviderCircuit({now: () => now, threshold: 2, cooldownMs: 20});
  const unstable = async () => { calls++; throw new DOMException('Synthetic timeout','TimeoutError'); };
  await assert.rejects(run('source-a', unstable), {name:'TimeoutError'});
  await assert.rejects(run('source-a', unstable), {name:'TimeoutError'});
  await assert.rejects(run('source-a', unstable), ProviderCoolingDown);
  assert.equal(await run('source-b', async () => 'backup result'), 'backup result');
  assert.equal(calls, 2);
  now = 20;
  let release;
  const recovery = run('source-a', () => new Promise(resolve => { release = resolve; }));
  await assert.rejects(run('source-a', unstable), ProviderCoolingDown);
  release('recovered');
  assert.equal(await recovery,'recovered');
  assert.equal(await run('source-a', async () => 'normal'),'normal');
});

test('permanent rejections, caller abort and failures outside the time window do not trip a circuit', async () => {
  let now = 0;
  const {run} = createProviderCircuit({now: () => now, threshold: 2, windowMs: 10});
  const fail = async () => { throw new DOMException('Synthetic timeout','TimeoutError'); };
  await assert.rejects(run('outside-window',fail), {name:'TimeoutError'});
  now = 11;
  await assert.rejects(run('outside-window',fail), {name:'TimeoutError'});
  assert.equal(await run('outside-window',async () => true), true);

  const controller = new AbortController();
  const cancelled = run('cancelled', async () => { controller.abort(); return fail(); }, controller.signal);
  await assert.rejects(cancelled, {name:'TimeoutError'});
  await assert.rejects(run('cancelled',fail), {name:'TimeoutError'});
  assert.equal(await run('cancelled',async () => true), true);

  const stub = async () => new Response(null,{status:401,headers:{'Retry-After':'600'}});
  for (let i=0;i<4;i++) await assert.rejects(providerJson('https://auth.example.invalid',{},{fetchImpl:stub}), /Provider unavailable$/);
});

test('Retry-After suspends only the affected origin, and no HEAD/POST request is retried', async () => {
  let primary = 0, backup = 0;
  const fetchImpl = async (url,{signal}) => {
    assert.ok(signal instanceof AbortSignal);
    if (new URL(url).hostname === 'primary.example.invalid') {
      primary++;
      return new Response(null,{status:429,headers:{'Retry-After':'9999999'}});
    }
    backup++;
    return Response.json({result:'available'});
  };
  const options = {fetchImpl,retryGet:true};
  await assert.rejects(providerJson('https://primary.example.invalid/list?fake-A', {method:'POST'}, options), /Provider unavailable$/);
  await assert.rejects(providerJson('https://primary.example.invalid/other?fake-B', {}, options), ProviderCoolingDown);
  assert.deepEqual(await providerJson('https://backup.example.invalid/list', {}, options), {result:'available'});
  assert.equal(primary,1);
  assert.equal(backup,1);
  let head = 0;
  const headFetch = async () => { head++; return new Response(null,{status:503}); };
  await assert.rejects(providerJson('https://head.example.invalid/list', {method:'HEAD'}, {fetchImpl:headFetch,retryGet:true}), /Provider unavailable$/);
  assert.equal(head,1);
});

test('an earlier success cannot clear a later opening, and failed half-open probes re-open', async () => {
  let clock = 0, resolveOld;
  const {run} = createProviderCircuit({now:() => clock,threshold:1,cooldownMs:20});
  const fail = async () => { throw new TypeError('fetch failed', {cause:{code:'ECONNRESET'}}); };
  const old = run('source', () => new Promise(resolve => { resolveOld = resolve; }));
  await assert.rejects(run('source',fail), {name:'TypeError'});
  resolveOld(true);
  assert.equal(await old,true);
  await assert.rejects(run('source',fail), ProviderCoolingDown);
  clock = 20;
  await assert.rejects(run('source',fail), {name:'TypeError'});
  await assert.rejects(run('source',fail), ProviderCoolingDown);
  clock = 40;
  assert.equal(await run('source',async () => true),true);
});

test('opted-in event GET retries a connection failure just once, never for an aborted caller',async()=>{
 let count=0;
 const stub=async()=>{if(++count===1)throw new TypeError('network unavailable',{cause:{code:'ECONNRESET'}});return Response.json({available:true});};
 assert.deepEqual(await providerJson('https://events-a.example.invalid/',{}, {fetchImpl:stub,retryGet:true,retryNetwork:true}),{available:true});
 assert.equal(count,2);
 count=0;
 const mixed=async()=>{if(++count===1)throw new TypeError('network unavailable',{cause:{code:'ECONNRESET'}});return new Response(null,{status:503});};
 await assert.rejects(providerJson('https://events-b.example.invalid/',{}, {fetchImpl:mixed,retryGet:true,retryNetwork:true}),/Provider unavailable/);
 assert.equal(count,2);
 const controller=new AbortController();
 const aborted=async()=>{controller.abort();throw controller.signal.reason;};
 await assert.rejects(providerJson('https://events-c.example.invalid/',{signal:controller.signal}, {fetchImpl:aborted,retryGet:true,retryNetwork:true}),{name:'AbortError'});
});
