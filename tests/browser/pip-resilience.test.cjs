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
 await send('Hello, Pip!');
 await chat.getByRole('button',{name:'Hello, Pip!',exact:true}).click();
 const greetings=['Hey! Good to see you.','Hi! What are you curious about today?','Hello! Staying close to home or dreaming up a getaway?'];
 for(const greeting of greetings)await chat.getByText(greeting,{exact:false}).waitFor();
 assert.equal(await chat.getByText(greetings[0],{exact:false}).count(),1);
 assert.deepEqual(calls,[]);
});
