import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import hostedHealth from '../api/health.mjs';

let child,base;
before(async()=>{
  const temp=createServer();
  await new Promise(r=>temp.listen(0,'127.0.0.1',r));
  const port=temp.address().port;
  await new Promise(r=>temp.close(r));
  base='http://127.0.0.1:'+port;
  // Make all provider requests synthetic. The test server cannot call any live service.
  const providerFixture = 'data:text/javascript,'+encodeURIComponent(`
    globalThis.fetch = async (url, options) => {
      const u = new URL(url);
      if (u.hostname === 'photon.komoot.io') return new Response(null, {status:503, headers:{'Retry-After':'15'}});
      if (u.hostname === 'api.open-meteo.com') return Response.json({timezone:'Asia/Tokyo'});
      if (u.hostname === 'www.ticketfairy.com') return Response.json({data:{events:[]}});
      throw new Error('No network calls allowed in this fixture');
    };
  `);
  const env={PORT:String(port),HOST:'127.0.0.1',AGENT_ENABLED:'false',PATH:process.env.PATH};
  child=spawn(process.execPath,['--import',providerFixture,'server/index.mjs'],{env,stdio:'pipe'});
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Server startup timed out')),5000);
    child.once('error',e=>{clearTimeout(timer);reject(e);});
    let startupError='';
    child.stderr.on('data',data=>{startupError=(startupError+data).slice(-1000);});
    child.once('exit',code=>{clearTimeout(timer);reject(Error('Server exited: '+code+' '+startupError));});
    child.stdout.on('data',s=>{if(String(s).includes('listening')){clearTimeout(timer);resolve();}});
  });
});
after(()=>{child?.kill();});

test('real HTTP server returns the same health body and headers as the packaged handler',async()=>{
  const res=await fetch(base+'/api/health?secret=not-in-body');
  const expected={headers:{}};
  hostedHealth({method:'GET'},{
    setHeader(name,value){expected.headers[name]=value;},
    status(code){expected.status=code;return this;},
    json(value){expected.body=value;},
  });
  assert.equal(res.status,expected.status);
  assert.deepEqual(await res.json(),expected.body);
  for(const [name,value] of Object.entries(expected.headers))assert.equal(res.headers.get(name),value);
  const notAllowed=await fetch(base+'/api/health',{method:'POST'});
  assert.equal(notAllowed.status,405);
  assert.equal(notAllowed.headers.get('allow'),'GET');
});

test('failed reverse lookup keeps city/currency manual and other HTTP endpoints available',async()=>{
  const city=await fetch(base+'/api/city-guide?mode=local&lat=35.68&lng=139.69');
  assert.equal(city.status,200);
  assert.equal(city.headers.get('x-wander-api-version'),'1');
  assert.deepEqual(await city.json(),{city:null,degraded:true});

  const currency=await fetch(base+'/api/trip-location?lat=35.68&lng=139.69',{headers:{'x-vercel-ip-country':'AU'}});
  assert.equal(currency.status,200);
  assert.deepEqual(await currency.json(),{country:null,currency:null,source:null,degraded:true});
  assert.equal((await fetch(base+'/api/health')).status,200);
  const events=await fetch(base+'/api/events?city=Seattle&lat=47.60&lng=-122.33&from=2026-12-12&to=2026-12-13&zone=America%2FLos_Angeles&country=US');
  assert.equal(events.status,200);
  assert.ok(Array.isArray((await events.json()).events));
});

test('disabled AI returns a useful response and no external call',async()=>{
  const res=await fetch(base+'/api/travel-agent',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"question":"test"}'});
  assert.equal(res.status,503);
  assert.match((await res.json()).message,/disabled/);
});
test('unknown API and unsupported methods return errors',async()=>{
  assert.equal((await fetch(base+'/api/unknown')).status,404);
  assert.equal((await fetch(base+'/api/travel-agent')).status,405);
});
