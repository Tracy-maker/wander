const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests require a local server.');

test('Pip opens an explicit destination instead of asking for browser location',async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage();
  await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:()=>{window.geoCalls=(window.geoCalls||0)+1;}}}));
  const queries=[];
  await page.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.pathname==='/api/discover'){
    queries.push(u.searchParams.get('lat'));
    return route.fulfill({json:{places:[{id:'tokyo-park',name:'Tokyo test park',latitude:Number(u.searchParams.get('lat')),longitude:Number(u.searchParams.get('lng')),kind:'park',rating:null}]}});
   }
   if(u.pathname==='/api/travel-agent')return route.abort();
   return u.origin===new URL(base).origin?route.continue():route.abort();
  });
  await page.goto(base);
  await page.getByRole('button',{name:'Ask Pip',exact:true}).click();
  await page.getByRole('textbox',{name:'Ask Pip'}).fill('Explore Tokyo');
  await page.getByRole('button',{name:'Send',exact:true}).click();
  const open=page.getByRole('link',{name:/Open Explore/});
  await open.waitFor();
  await open.click();
  await page.waitForFunction(()=>document.querySelector('.ww-discovery-area-name')?.textContent.includes('Tokyo, Japan'));
  await page.getByRole('heading',{name:'Tokyo test park',exact:true}).waitFor();
  assert.deepEqual(queries,['35.6762']);
  assert.equal(await page.evaluate(()=>window.geoCalls||0),0);
 }finally{await browser.close();}
});

test('Pip keeps a self-reported city for nearby follow-ups and shares its city links on demand',async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage();
  const posted=[];
  await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:()=>{window.geoCalls=(window.geoCalls||0)+1;}}}));
  await page.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.pathname==='/api/travel-agent'){
    posted.push(route.request().postDataJSON().location);
    return route.fulfill({json:{answer:'Forecast received for the selected city.'}});
   }
   if(u.hostname==='api.open-meteo.com')return route.fulfill({status:503,body:'fixture'});
   if(u.pathname==='/api/city-guide'&&u.searchParams.get('mode')==='local')return route.fulfill({json:{city:{name:'Singapore',country:'SG',zone:'Asia/Singapore',lat:1.35,lng:103.82}}});
   if(u.pathname==='/api/events')return route.fulfill({json:{events:[],sources:[]}});
   return u.origin===new URL(base).origin?route.continue():route.abort();
  });
  await page.goto(base);
  await page.getByRole('button',{name:'Ask Pip',exact:true}).click();
  const chat=page.getByRole('complementary',{name:'Pip travel assistant'});
  const ask=async message=>{await chat.getByRole('textbox',{name:'Ask Pip'}).fill(message);await chat.getByRole('button',{name:'Send',exact:true}).click();};
  await ask("I'm currently in Singapore");
  await chat.getByText('Got it. I’ll use Singapore for this chat.',{exact:true}).waitFor();
  await ask('What is the weather here?');
  await chat.getByText('Forecast received for the selected city.',{exact:true}).waitFor();
  assert.deepEqual(posted.map(city=>city.label),['Singapore']);
  await chat.getByRole('link',{name:/Check weather/}).click();
  await page.getByRole('heading',{name:'Singapore',exact:true}).waitFor();
  await chat.getByRole('link',{name:/Find events/}).click();
  await page.getByRole('heading',{name:/^Singapore events/}).waitFor();
  assert.equal(await page.evaluate(()=>window.geoCalls||0),0);
 }finally{await browser.close();}
});
