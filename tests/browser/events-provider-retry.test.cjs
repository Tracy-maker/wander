const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createServer}=require('node:http');
const {once}=require('node:events');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');

test('explicit retry reaches recovered providers through the Events API rather than reusing partial cache',async t=>{
 const realFetch=global.fetch;
 const originalKey=process.env.TICKETMASTER_API_KEY;
 delete process.env.TICKETMASTER_API_KEY;
 t.after(()=>{
  global.fetch=realFetch;
  if(originalKey!==undefined)process.env.TICKETMASTER_API_KEY=originalKey;
 });
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const providerCalls={fairy:0,joino:0};
 global.fetch=async (input,init)=>{
  const url=new URL(input instanceof URL||typeof input==='string'?input:input.url);
  if(url.hostname==='www.ticketfairy.com'){
   providerCalls.fairy++;
   return Response.json({data:{events:[{displayName:'Verified Tokyo fixture event',startDate:date,endDate:date,
    url:'https://example.com/fairy',venue:{name:'Public fixture hall',city:'Tokyo',country:'JP',latitude:35.6763,longitude:139.6503},
    startingPrice:{amount:0}}]}});
  }
  if(url.hostname==='joino.me'){
   providerCalls.joino++;
   if(providerCalls.joino===1)return Response.json({temporarilyUnavailable:true});
   return Response.json({events:[{id:'recovered',title:'Recovered Tokyo fixture event',start_date:date,end_date:date,
    location_name:'Tokyo Arts Hall',joino_url_en:'https://example.com/joino',is_free:true}]});
  }
  if(['localhost','127.0.0.1'].includes(url.hostname))return realFetch(input,init);
  throw Error('Unexpected provider in the fixture: '+url.hostname);
 };
 // Exercise the real HTTP handler and its cache. Only the underlying providers
 // are faked, so a retry that never consults them cannot pass this test.
 const {default:events}=await import('../../server/api-handlers/events.mts');
 const handler=createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');
  return events({method:req.method,query:Object.fromEntries(url.searchParams),socket:req.socket},{
   setHeader:(name,value)=>res.setHeader(name,value),
   status:code=>({json:value=>{res.statusCode=code;res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));}}),
  });
 });
 handler.listen(0,'127.0.0.1');
 await once(handler,'listening');
 t.after(()=>new Promise(resolve=>handler.close(resolve)));
 const api='http://127.0.0.1:'+handler.address().port;
 const browser=await chromium.launch();
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:820},timezoneId:'Asia/Tokyo'});
 await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(_ok,err){err({code:1});}}}));
 const queries=[];
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin!==new URL(base).origin)return route.abort();
  if(url.pathname==='/api/city-guide')return route.fulfill({json:{cities:[],places:[]}});
  if(url.pathname!=='/api/events')return route.continue();
  queries.push(Object.fromEntries(url.searchParams));
  const response=await route.fetch({url:api+url.pathname+url.search});
  return route.fulfill({response});
 });
 await page.goto(base+'/events');
 await page.getByLabel('Find event city').fill('Tokyo');
 await page.getByRole('button',{name:'Find city',exact:true}).click();
 await page.getByRole('button',{name:'Set travel city',exact:true}).click();
 await page.getByRole('heading',{name:'Verified Tokyo fixture event'}).waitFor();
 assert.deepEqual(providerCalls,{fairy:1,joino:1});
 assert.equal(queries[0].refresh,undefined);
 const initialRequests=queries.length;
 const retry=page.getByRole('button',{name:'Retry event listings'});
 await retry.click();
 await page.getByRole('heading',{name:'Recovered Tokyo fixture event'}).waitFor();
 assert.equal(await page.getByRole('heading',{name:'Verified Tokyo fixture event'}).isVisible(),true);
 assert.equal(await retry.count(),0);
 assert.ok(queries.slice(initialRequests).some(params=>params.refresh==='1'));
 assert.deepEqual(queries.slice(initialRequests).find(params=>params.refresh==='1'),{...queries[0],refresh:'1'});
 assert.deepEqual(providerCalls,{fairy:2,joino:2});
 const afterRetry=queries.length;
 await page.reload();
 await page.getByRole('heading',{name:'Recovered Tokyo fixture event'}).waitFor();
 assert.ok(queries.length>afterRetry);
 for(const query of queries.slice(afterRetry))assert.deepEqual(query,queries[0]);
 assert.deepEqual(providerCalls,{fairy:2,joino:2});
});
