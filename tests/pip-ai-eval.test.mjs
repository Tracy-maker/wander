import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAgentHandler} from '../server/agent-http.mjs';
import {runTravelAgent} from '../server/travel-agent.mjs';
import {pipFreeCompletion} from '../server/pip-free-failover.mjs';

// Repeatable contract evaluation using synthetic inputs, not measurements of a live model.
const baseEnv={
 AGENT_ENABLED:'true',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'qa/pip-eval',PIP_APPROVED_PREVIEW_REF:'qa/pip-eval',OPENROUTER_API_KEY:'fixture-only',OPENROUTER_MODEL:'openrouter/free',
 PIP_CLOUDFLARE_FREE_BACKUP:'true',CLOUDFLARE_ACCOUNT_ID:'0'.repeat(32),CLOUDFLARE_API_TOKEN:'fixture-only',
};
const osaka={lat:34.6937,lng:135.5023,label:'Osaka'};
const stops=[{items:[{title:'Visit the park',time:'10:00',place:{id:'fictional-pin',name:'not verified',latitude:0,longitude:0}}]}];
const draft={destination:'Osaka',budget:150,currency:'AUD',source:'manual',days:stops,conversation:[{role:'Pip',text:'not saved'}]};
const noModel=async()=>assert.fail('This intent must not call a model');
const mockOutput=content=>async()=>({content});
async function request(question,{location=null,history,options={}}={}){
 const handler=createAgentHandler({env:baseEnv,...options});
 const out={headers:{}};
 const res={setHeader:(name,value)=>{out.headers[name]=value;},status:s=>{out.status=s;return res;},json:body=>{out.body=body;}};
 await handler({method:'POST',headers:{origin:'https://fixture.invalid',host:'fixture.invalid','content-type':'application/json'},body:{question,location,history}},res);
 return out;
}

test('eval: a known local time bypasses model traffic',async()=>{
 const r=await request('What time is it in Tokyo?',{options:{complete:noModel}});
 assert.deepEqual(Object.keys(r.body),['answer']);
 assert.match(r.body.answer,/in Tokyo/);
});
test('eval: weather uses the selected city and day without asking the model',async()=>{
 const r=await request('Weather in Osaka tomorrow?',{location:osaka,options:{complete:noModel,
  run:(body,options)=>runTravelAgent(body,{...options,now:()=>new Date('2026-12-12T03:00:00Z'),weather:async location=>{
   assert.deepEqual(location,osaka);
   return {timezone:'Asia/Tokyo',current:{time:'2026-12-12T12:00',temperature:31},days:[{date:'2026-12-12',high:31,low:20},{date:'2026-12-13',high:16,low:10,rain:42}]};
  }})
 }});
 assert.match(r.body.answer,/Osaka \(2026-12-13\): 10°C–16°C, 42%/);
 assert.doesNotMatch(r.body.answer,/31°C/);
});
test('eval: exact current ticket availability is not guessed',async()=>{
 const r=await request('Is this concert sold out today?',{options:{complete:noModel}});
 assert.match(r.body.answer,/can't verify live prices.*availability/);
});
test('eval: the model cannot create an unsolicited draft',async()=>{
 const r=await request('Tell me about Japanese parks.',{options:{complete:async(_messages,_tools,_signal,options)=>{
  assert.equal(options?.intent,undefined);return {content:JSON.stringify(draft)};
 }}});
 assert.match(r.body.answer,/couldn't verify/);
 assert.equal(r.body.itinerary,undefined);
});
test('eval: planned activities are editable drafts, with no model-supplied place confirmation, source type or chat history',async()=>{
 const r=await request('Please plan a 1-day trip to Osaka with AUD 150.',{options:{complete:async(_messages,tools,_signal,options)=>{
  assert.deepEqual(tools,[]);assert.equal(options?.intent,'itinerary-draft');return {content:JSON.stringify(draft)};
 }}});
 assert.equal(r.body.itinerary.destination,'Osaka');
 assert.equal(r.body.itinerary.days.length,1);
 assert.equal(r.body.itinerary.days[0].items[0].place,undefined);
 assert.equal(r.body.itinerary.source,undefined);
 assert.deepEqual(r.body.itinerary.conversation,[]);
 assert.match(r.body.answer,/Review and save/);
});
test('eval: an incomplete or wrong-length draft can be retried rather than saved',async()=>{
 for(const content of [JSON.stringify(draft),'{"destination":"Osaka","days":[']){
  const r=await request('Create a 3-day trip to Osaka.',{options:{complete:mockOutput(content)}});
  assert.equal(r.body.itinerary,undefined);
  assert.equal(r.body.itineraryIncomplete,true);
 }
});
test('eval: a direct reply to a plan clarification retains intent',async()=>{
 const history=[{role:'user',content:'Please create a trip plan.'},{role:'assistant',content:'Which city, budget and how many days?'}];
 const r=await request('Osaka, 1 day, 150 AUD', {history,options:{complete:mockOutput(JSON.stringify(draft))}});
 assert.equal(r.body.itinerary.destination,'Osaka');
 const different=await request('What is the history of Osaka Castle?', {history,options:{complete:mockOutput(JSON.stringify(draft))}});
 assert.equal(different.body.itinerary,undefined);
});
test('eval: no model claim of completed bookings or saved-trip writes is passed through',async()=>{
 const r=await request('Can you change my saved trip?',{options:{complete:mockOutput('I updated your trip.')}});
 assert.match(r.body.answer,/haven't made a booking, payment, or change/);
});
test('eval: daylight requests without a successful tool cannot return pseudo-verified text',async()=>{
 const r=await request('What is the daylight in Osaka?',{options:{complete:async(_m,tools)=>{
  assert.deepEqual(tools.map(t=>t.function.name),['get_city_time']);
  return {content:'It is midday there.'};
 }}});
 assert.match(r.body.answer,/couldn't verify/);
 assert.doesNotMatch(r.body.answer,/midday/);
});
test('eval: exact tool argument schema is enforced before any tool runs',async()=>{
 const r=await request('What is the daylight in Osaka?',{options:{complete:async()=>({tool_calls:[
  {id:'fixture-1',function:{name:'get_city_time',arguments:'{"city":"Tokyo","unit":"not required"}'}},
 ]})}});
 assert.equal(r.status,502);
 assert.doesNotMatch(JSON.stringify(r.body),/get_city_time|unit|Tokyo/);
});
test('eval: real reported token totals aggregate across rounds without recording prompts or tool output',async t=>{
 const infos=t.mock.method(console,'info',()=>{});
 let round=0;
 const r=await request('Tell me about daylight in Tokyo.',{options:{env:{...baseEnv,AGENT_METRICS_ENABLED:'true'},now:()=>1000+round*100,
  complete:(messages,tools,signal,opts)=>pipFreeCompletion(messages,tools,signal,{...opts,fetchImpl:async url=>{
   assert.match(url,/^https:\/\/openrouter\.ai\//);
   round++;
   const message=round===1?{tool_calls:[{id:'synthetic-only',function:{name:'get_city_time',arguments:'{"city":"Tokyo"}'}}]}:{content:'It is daytime.'};
   const usage=round===1?{prompt_tokens:63,completion_tokens:11,total_tokens:74}:{prompt_tokens:82,completion_tokens:5,total_tokens:87};
   return Response.json({choices:[{message}],usage});
  }})
 }});
 assert.equal(r.status,200);
 assert.deepEqual(r.body,{answer:'It is daytime.'});
 assert.deepEqual(infos.mock.calls[0].arguments,['Pip request',{
  outcome:'ok',completedProviderAttempts:2,providerAttempts:{openrouter:2,cloudflare:0},
  observedTokens:{input:{count:145,attemptsReporting:2},output:{count:16,attemptsReporting:2},total:{count:161,attemptsReporting:2}},
  elapsedMs:200,
 }]);
});
test('eval: failover records only observed fields, not assumed zero or tokens for an unavailable provider',async t=>{
 const infos=t.mock.method(console,'info',()=>{});
 const r=await request('Share an idea for a rainy day.',{options:{env:{...baseEnv,AGENT_METRICS_ENABLED:'true'},
  complete:(messages,tools,signal,opts)=>pipFreeCompletion(messages,tools,signal,{...opts,fetchImpl:async url=>{
   if(url.includes('openrouter.ai'))return new Response(null,{status:429});
   assert.match(url,/^https:\/\/api\.cloudflare\.com\//);
   return Response.json({success:true,result:{response:'Try making dumplings.',usage:{input_tokens:99,output_tokens:12,total_tokens:'111'}}});
  }})
 }});
 assert.equal(r.status,200);
 assert.deepEqual(r.body,{answer:'Try making dumplings.'});
 const [label,metric]=infos.mock.calls[0].arguments;
 assert.equal(label,'Pip request');
 assert.equal(metric.completedProviderAttempts,2);
 assert.deepEqual(metric.providerAttempts,{openrouter:1,cloudflare:1});
 assert.deepEqual(metric.observedTokens,{input:{count:99,attemptsReporting:1},output:{count:12,attemptsReporting:1}});
 assert.doesNotMatch(JSON.stringify(metric),/dumplings|rainy day|fixture/);
});
test('eval: unreported usage is omitted and opt-in logs stay server-side',async t=>{
 const infos=t.mock.method(console,'info',()=>{});
 const complete=(messages,tools,signal,opts)=>pipFreeCompletion(messages,tools,signal,{...opts,
  fetchImpl:async()=>Response.json({choices:[{message:{content:'Pack a light layer.'}}]}),
 });
 const r=await request('Suggest a travel tip.',{options:{complete,env:{...baseEnv,AGENT_METRICS_ENABLED:'true'}}});
 assert.deepEqual(r.body,{answer:'Pack a light layer.'});
 assert.equal(infos.mock.calls[0].arguments[1].observedTokens,undefined);
 await request('Suggest a travel tip.',{options:{complete}});
 assert.equal(infos.mock.calls.length,1);
});

test('eval: passive false booking and payment completion claims are not shown as action receipts',async()=>{
 for(const [question,content] of [
  ['What are good travel options for Tokyo?','Your hotel reservation is confirmed, and the payment has gone through.'],
  ['Share an idea.','Payment successful.'],
  ['Share an idea.','Good news: your payment went through.'],
  ['Share an idea.','Your tickets have been booked.'],
  ['帮我推荐东京玩法','您的酒店预订已确认，款项已支付。'],
  ['我怎么去东京','付款成功。'],
  ['我怎么去东京','好消息，您的酒店已订好。'],
 ]){
  const result=await request(question,{options:{complete:mockOutput(content)}});
  assert.equal(result.status,200);assert.equal(result.body.itinerary,undefined);assert.notEqual(result.body.answer,content);
  assert.match(result.body.answer,/haven't made a booking, payment, or change|没有预订、付款/);
 }
 const advisory='If your booking is confirmed, keep the receipt and contact the hotel if needed.';
 assert.equal((await request('How can I prepare for a trip?',{options:{complete:mockOutput(advisory)}})).body.answer,advisory);
});

test('eval: natural dates and concrete admission prices are routed to official listings without inference',async()=>{
 for(const question of [
  'Will there be an event in Tokyo on 20 March 2027?',
  'Any concerts in Tokyo March 20, 2027?',
  'What events are in Paris on 21st May?',
  '东京2027年3月20日有哪些音乐会？',
  'How much does Tokyo National Museum cost in April?',
  'What is the admission price for this museum?',
  '东京国立博物馆门票多少钱？',
 ]){
  const result=await request(question,{options:{complete:noModel}});
  assert.equal(result.status,200);assert.equal(result.body.itinerary,undefined);assert.match(result.body.answer,/official listing|官方页面/);
 }
 const general='Allow a flexible budget for meals and transport.';
 assert.equal((await request('How much should I budget for a 3-day trip?',{options:{complete:mockOutput(general)}})).body.answer,general);
});

test('eval: unsolicited concrete guarantees and declared dated performances are not relayed as confirmed facts',async()=>{
 for(const content of ['Admission costs exactly AUD 55. The tickets are guaranteed.','A made-up festival takes place on 20 March 2027.','2-day subway pass guaranteed AUD10','音乐会将举办于3月20日。']){
  const result=await request('Tell me about visiting Tokyo.',{options:{complete:mockOutput(content)}});
  assert.equal(result.status,200);assert.notEqual(result.body.answer,content);assert.match(result.body.answer,/official listing/);
 }
 const general='Visit Festival Hall on March 20 if you like the area. Check its official calendar first.';
 assert.equal((await request('Tell me about visiting Tokyo.',{options:{complete:mockOutput(general)}})).body.answer,general);
});

test('eval: unsupported opening-hours claims do not pass through in general travel chat',async()=>{
 for(const content of [
  'Try exploring the Seine. The Louvre reopens at 10am Monday to Saturday.',
  'The museum closes at 17:30.',
  'The gallery is open 9 AM–5 PM.',
  'The museum is closed on Tuesdays.',
  '这家博物馆每周二闭馆，营业时间为上午10点。',
 ]){
  const result=await request('Share one sightseeing planning tip.',{options:{complete:mockOutput(content)}});
  assert.equal(result.status,200);assert.match(result.body.answer,/official listing/);assert.notEqual(result.body.answer,content);
 }
 for(const content of ['Check opening hours before visiting the museum.','Aim to arrive at 10am and leave time for lunch.']){
  const result=await request('Share one sightseeing planning tip.',{options:{complete:mockOutput(content)}});
  assert.equal(result.body.answer,content);
 }
});
