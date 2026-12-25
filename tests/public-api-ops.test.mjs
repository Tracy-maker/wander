import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApiMetrics, createPublicHandler} from '../server/public-api.mjs';

const request = {method:'GET',headers:{'x-vercel-forwarded-for':'DO-NOT-LOG-IP','x-ignored':'DO-NOT-LOG-HEADER'},query:{location:'DO-NOT-LOG-QUERY'}};
const response = () => ({
  headers:{},
  statusCode:null,
  setHeader(name,value){this.headers[name]=value;},
  status(code){this.statusCode=code;return this;},
  json(value){this.value=value;return this;},
});

test('the API emits bounded count and latency buckets, never query, IP, errors or provider payload', async () => {
  let now = 0;
  const reports=[];
  const metrics = createApiMetrics({report:(...values)=>reports.push(values),now:()=>now,batchSize:5});
  let i = 0;
  const handlers = createPublicHandler('events', {
    now:()=>now, metrics, env:{API_METRICS_ENABLED:'true'},
    rateLimited:()=>i===2,
    run: async () => {
      now += i===0 ? 75 : i===1 ? 290 : 8000;
      if(i===3)throw Object.assign(Error('DO-NOT-LOG-ERROR'), {status:503});
      return {partial:i===1, payload:'DO-NOT-LOG-PROVIDER'};
    },
  });
  assert.equal((await handlers(request,response())).statusCode,200);
  i++; assert.equal((await handlers(request,response())).statusCode,200);
  i++; assert.equal((await handlers(request,response())).statusCode,429);
  i++; const failed = await handlers(request,response());
  assert.equal(failed.statusCode,503);
  assert.deepEqual(failed.value,{message:'Provider unavailable.'});
  i++; assert.equal((await handlers({...request,method:'POST'},response())).statusCode,405);
  assert.deepEqual(reports,[['wander.api.summary',{
    route:'events',apiVersion:'1',requests:5,ok:1,degraded:1,invalid:1,throttled:1,failed:1,
    latencyMs:{under100:3,under500:1,under2000:0,under7000:0,atLeast7000:1},
  }]]);
  assert.doesNotMatch(JSON.stringify(reports),/DO-NOT-LOG/);
});

test('metrics are disabled by default and logging failures cannot suppress a valid response', async () => {
  for (const enabled of [false,true]) {
    let reports = 0;
    const metrics = createApiMetrics({report:()=>{reports++;throw Error('fixture report failure');},batchSize:1});
    const handler = createPublicHandler('events',{
      metrics, env:enabled?{API_METRICS_ENABLED:'true'}:{},
      run:async()=>({some:'data'}),rateLimited:()=>false,
    });
    assert.equal((await handler(request,response())).statusCode,200);
    assert.equal(reports,Number(enabled));
  }
});

test('route response policy retains safe error visibility and retry copy for every public route', async () => {
  const known = 'Invalid city time zone.';
  const cases = [
    ['city-guide', 'City guide unavailable. Try again shortly.', false, 'Too many requests. Try again shortly.'],
    ['discover', 'Provider unavailable.', true, 'Too many requests. Try again shortly.'],
    ['events', 'Provider unavailable.', true, 'Too many requests. Try again shortly.'],
    ['trip-location', 'Location lookup unavailable.', false, 'Too many requests.'],
  ];
  for (const [route, fallback, canShowKnown, throttled] of cases) {
    for (const [message, status, expectedStatus, expectedMessage] of [
      [known, 400, 400, canShowKnown ? known : fallback],
      ['private upstream details', 403, 503, fallback],
    ]) {
      const handler = createPublicHandler(route, {
        env:{}, rateLimited:()=>false,
        run:async()=>{throw Object.assign(Error(message), {status});},
      });
      const result = await handler(request,response());
      assert.equal(result.statusCode,expectedStatus,route);
      assert.deepEqual(result.value,{message:expectedMessage},route);
    }
    const handler = createPublicHandler(route, {
      env:{}, rateLimited:()=>true, run:async()=>assert.fail('A throttled request must not call upstream.'),
    });
    const limited = await handler(request,response());
    assert.equal(limited.statusCode,429,route);
    assert.equal(limited.headers['Retry-After'],'60',route);
    assert.deepEqual(limited.value,{message:throttled},route);
  }
});

test('only typed event-provider rate limits escape the public handler as 429',async()=>{
 const known='Event sources are temporarily rate limited.';
 for(const [route,message,status] of [['events',known,429],['events','private quota details',503],['discover',known,503]]){
  const h=createPublicHandler(route,{env:{},rateLimited:()=>false,run:async()=>{throw Object.assign(Error(message),{status:429});}});
  const result=await h(request,response());
  assert.equal(result.statusCode,status);
  assert.doesNotMatch(JSON.stringify(result.value),/private quota details/);
 }
});
