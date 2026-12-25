const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests require a local server.');
const planKey='wander.pip.itineraries.v1';
const oldTrip={destination:'Osaka',name:'Existing Osaka trip',id:'existing-osaka',budget:25000,currency:'JPY',startDate:'2026-12-12',days:[{items:[{title:'Museum visit',time:'11:00'}]}]};
async function setup(t,routeAgent){
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage();
 await page.addInitScript(({planKey,oldTrip})=>{
  localStorage.setItem(planKey,JSON.stringify([oldTrip]));
  Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:()=>{window.geoCalls=(window.geoCalls||0)+1;}}});
 },{planKey,oldTrip});
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.pathname==='/api/travel-agent')return routeAgent(route);
  return url.origin===new URL(base).origin?route.continue():route.abort();
 });
 await page.goto(base+'/trip');
 await page.getByRole('button',{name:'Ask Pip',exact:true}).click();
 const chat=page.getByRole('complementary',{name:'Pip travel assistant'});
 const input=chat.getByRole('textbox',{name:'Ask Pip'});
 const send=async text=>{await input.fill(text);await chat.getByRole('button',{name:'Send',exact:true}).click();};
 return {page,chat,send,input};
}

test('Pip stops waiting, keeps the unsent text and ignores the old reply',async t=>{
 let resume, received;
 const waited=new Promise(resolve=>{received=resolve;});
 const unpause=new Promise(resolve=>{resume=resolve;});t.after(resume);
 const issued=[];
 const {chat,send,input}=await setup(t,async r=>{
  issued.push(r.request().postDataJSON());
  if(issued.length===1){
   received();await unpause;
   await r.fulfill({json:{answer:'Late reply from superseded request'}}).catch(()=>{});
  }else return r.fulfill({json:{answer:'A fresh answer'}});
 });
 const q='Find general museum ideas for Tokyo.';
 await send(q);await waited;
 await chat.getByRole('button',{name:'Stop waiting'}).click();
 assert.equal(await input.inputValue(),q);
 assert.equal(await chat.getByRole('status').count(),0);
 await send('Tell me about food in Osaka.');
 await chat.getByText('A fresh answer',{exact:false}).waitFor();
 resume();
 assert.equal(await chat.getByText(/Late reply/).count(),0);
 assert.deepEqual(issued[1].history,[]);
});

test('Pip uses a named weather city without changing the user’s chat locality or saved trip',async t=>{
 const queries=[];
 const {page,chat,send}=await setup(t,r=>{
  queries.push(r.request().postDataJSON());
  return r.fulfill({json:{answer:'Verified fixture forecast'}});
 });
 await send("I'm currently in Melbourne");
 await chat.getByText(/use Melbourne.* for this chat/).waitFor();
 await send('What is the weather in Tokyo tomorrow?');
 await chat.getByText(/Verified fixture forecast/).last().waitFor();
 await Promise.all([page.waitForResponse('**/api/travel-agent'),send('What is the weather here?')]);
 await chat.getByText(/Verified fixture forecast/).last().waitFor();
 assert.match(queries[0].location.label,/Tokyo/);
 assert.match(queries[1].location.label,/Melbourne/);
 assert.equal(await page.evaluate(()=>window.geoCalls||0),0);
 await send('Delete my saved itinerary');
 await chat.getByText(/haven’t changed your saved trip/).waitFor();
 await chat.getByRole('link',{name:/Open My Trip/}).waitFor();
 assert.equal(queries.length,2,'no model or destructive tool is called on a clear saved-trip write request');
 assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),planKey),[oldTrip]);
});

test('Pip accepts a city-only follow-up to a weather question',async t=>{
 const requests=[];
 const {chat,send}=await setup(t,r=>{
  requests.push(r.request().postDataJSON());
  return r.fulfill({json:{answer:'Verified weather in Tokyo for tomorrow'}});
 });
 await send('What is the weather tomorrow?');
 await chat.getByText(/Which city would you like the forecast for/).waitFor();
 assert.equal(requests.length,0);
 await send('Tokyo');
 await chat.getByText(/Verified weather in Tokyo for tomorrow/).waitFor();
 assert.equal(requests[0].question,'What is the weather tomorrow?');
 assert.match(requests[0].location.label,/Tokyo/);
});

test('Pip grounds an exchange-rate question without sending it to the AI or changing the trip',async t=>{
 const {page,chat,send}=await setup(t,()=>assert.fail('The conversion should bypass the AI'));
 await page.route('https://open.er-api.com/v6/latest/USD',r=>{
  const today=Math.floor(Date.now()/1000)-3600;
  return r.fulfill({json:{result:'success',base_code:'USD',rates:{USD:1,AUD:1.5,IDR:15000},time_last_update_unix:today,time_next_update_unix:today+86400}});
 });
 await send('Convert 100 AUD to IDR');
 await chat.getByText(/100 AUD ≈ 1,000,000 IDR/).waitFor();
 assert.equal(await chat.getByRole('link',{name:'Rates By Exchange Rate API',exact:true}).getAttribute('href'),'https://www.exchangerate-api.com');
 await chat.getByRole('link',{name:/Open Currency/}).waitFor();
 assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),planKey),[oldTrip]);
});


test('Pip varies repeated greetings across typed messages and quick replies',async t=>{
 const calls=[];
 const {chat,send}=await setup(t,route=>{
  calls.push(route.request().url());
  return route.fulfill({json:{answer:'Unexpected provider call'}});
 });
 await chat.getByRole('button',{name:'Hello, Pip!',exact:true}).click();
 await send('How are you?');
 await send('你好！');
 await chat.getByRole('button',{name:'Hello, Pip!',exact:true}).click();
 const greetings=['Hey! Good to see you.','Hi there! What’s on your mind?','Hello! Happy to chat. Where shall we start?'];
 for(const greeting of greetings)await chat.getByText(greeting,{exact:false}).waitFor();
 assert.equal(await chat.getByText(greetings[0],{exact:false}).count(),1);
 assert.deepEqual(calls,[]);
});

test('Pip still answers a source-backed forecast during the model quota pause',async t=>{
 const {runTravelAgent}=await import('../../server/travel-agent.mjs');
 const questions=[];
 const {page,chat,send,input}=await setup(t,async route=>{
  const request=route.request().postDataJSON();
  questions.push(request.question);
  if(questions.length===1)return route.fulfill({status:429,headers:{'Retry-After':'120'},json:{code:'free_quota_paused'}});
  const answer=await runTravelAgent(request,{
   complete:()=>assert.fail('A forecast on the data-only path must not call a model'),
   now:()=>new Date('2026-12-18T05:00:00Z'),
   weather:async()=>({timezone:'Australia/Melbourne',current:{temperature:19,time:'2026-12-18T16:00',code:0},days:[]}),
  });
  return route.fulfill({json:answer});
 });
 await send("I'm currently in Melbourne");
 await chat.getByText(/use Melbourne.* for this chat/).waitFor();
 await send('Suggest a walking route with museums.');
 await chat.getByText(/has reached its free limit/).waitFor();
 assert.equal(await input.inputValue(),'Suggest a walking route with museums.');
 await send('Suggest a walking route with cafés.');
 await chat.getByText(/has reached its free limit/).nth(1).waitFor();
 await send('What is the weather here now?');
 await chat.getByText(/Melbourne.*19\s*°/).waitFor();
 assert.deepEqual(questions,['Suggest a walking route with museums.','What is the weather here now?']);
 assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),planKey),[oldTrip]);
});

test('Pip’s free provider timeout opens the existing guided fallback without invoking AI or saving a trip',async t=>{
 let calls=0;
 const {page,chat,send,input}=await setup(t,r=>{
  calls++;
  return r.fulfill({status:504,json:{error:'provider timeout'}});
 });
 const prompt='Create a one-day travel itinerary for Adelaide with a museum.';
 await send(prompt);
 await chat.getByText(/No trip draft came back/).waitFor();
 assert.equal(await input.inputValue(),prompt);
 await chat.getByRole('link',{name:/Make a plan without Pip/}).waitFor();
 await chat.getByRole('button',{name:'Continue with guided planning (no AI)',exact:true}).click();
 await chat.getByRole('region',{name:'Plan a trip with Pip'}).getByRole('combobox',{name:'Departure city'}).waitFor();
 assert.equal(calls,1);
 assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),planKey),[oldTrip]);
});


test('Pip keeps private detail input local, excludes it from later chat and does not edit saved trips',async t=>{
 const calls=[];
 const {page,chat,send,input}=await setup(t,r=>{
  calls.push(r.request().postDataJSON());return r.fulfill({json:{answer:'General travel advice'}});
 });
 const privateQuestion='Please use booking reference ABC123 for my hotel.';
 await send(privateQuestion);
 await chat.getByText(/For your privacy, remove booking/).waitFor();
 assert.equal(await input.inputValue(),privateQuestion);
 assert.equal(calls.length,0);
 await send('Give me ideas for a city museum.');
 await chat.getByText('General travel advice',{exact:false}).waitFor();
 assert.equal(calls.length,1);assert.doesNotMatch(JSON.stringify(calls),/ABC123/);
 await send('Make changes to my current trip');
 await chat.getByText(/haven’t changed your saved trip/).waitFor();
 assert.equal(calls.length,1);
 assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),planKey),[oldTrip]);
});
