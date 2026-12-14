const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');
const localCity={name:'Tampere',country:'FI',lat:61.5,lng:23.76,zone:'Europe/Helsinki'};
const paris={name:'Paris',country:'FR',lat:48.86,lng:2.35,zone:'Europe/Paris'};
const storage='wanderwhiz.event.destination.v1';
async function withPage({geo,manual,fail=false,legacy=false},run){
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage({timezoneId:'Australia/Melbourne'});
  await page.addInitScript(({geo,manual,legacy,storage,paris})=>{
   if(manual||legacy)localStorage.setItem(storage,JSON.stringify({manual,primary:manual?paris:{name:'Melbourne',country:'AU',zone:'Australia/Melbourne',lat:-37.81,lng:144.96}}));
   Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(ok,error){
    window.geoCalls=(window.geoCalls||0)+1;
    if(geo==='deny')error({code:1});
    else if(geo==='slow')window.releasePosition=()=>ok({coords:{latitude:61.4978,longitude:23.761}});
    else ok({coords:{latitude:61.4978,longitude:23.761}});
   }}});
  },{geo,manual,legacy,storage,paris});
  const calls=[];
  await page.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.pathname==='/api/events'){calls.push({type:'events',params:u.searchParams});return route.fulfill({json:{events:[]}});}
   if(u.pathname==='/api/city-guide'){
    const mode=u.searchParams.get('mode');
    if(mode==='local'){calls.push({type:'local',params:u.searchParams});return fail?route.fulfill({status:503,json:{message:'Unavailable'}}):route.fulfill({json:{city:localCity}});}
    return route.fulfill({json:mode==='nearby'?{cities:[]}:{places:[]}});
   }
   return u.origin===new URL(base).origin?route.continue():route.abort();
  });
  await page.goto(base+'/events');
  await run(page,calls);
 }finally{await browser.close();}
}
const calendar=page=>page.getByRole('region',{name:'Travel city monthly events calendar'});
async function chooseParis(page){
 await page.getByLabel('Find event city').fill('Paris');
 await page.getByRole('button',{name:'Find city',exact:true}).click();
 await page.getByRole('button',{name:'Set travel city'}).click();
 await calendar(page).getByRole('heading',{name:/Paris, France ·/}).waitFor();
}
test('Events denies browser location without querying the timezone city or a stale automatic city',async()=>withPage({geo:'deny',legacy:true},async(page,calls)=>{
 await page.getByText('Couldn’t find your location. Search for a city instead.').waitFor();
 assert.equal(await calendar(page).count(),0);
 assert.equal(calls.length,0);
 await chooseParis(page);
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('wanderwhiz.event.destination.v1')).manual);
 assert.equal(calls.filter(c=>c.type==='events').at(-1)?.params.get('city'),'Paris');
}));
test('Events starts in the actual resolved city, not the browser timezone example',async()=>withPage({geo:'allow'},async(page,calls)=>{
 await calendar(page).getByText(/No verified listings for (?:today|this date)/).waitFor();
 const local=calls.find(c=>c.type==='local');
 assert.equal(local?.params.get('lat'),'61.50');
 assert.equal(local?.params.get('lng'),'23.76');
 const events=calls.filter(c=>c.type==='events');
 assert.ok(events.length>0);
 assert.ok(events.every(c=>c.params.get('city')==='Tampere'&&c.params.get('zone')==='Europe/Helsinki'));
 assert.equal(await calendar(page).getByRole('heading',{name:/Tampere, Finland ·/}).count(),1);
}));
test('Events only asks for manual city when the consented location lookup fails',async()=>withPage({geo:'allow',fail:true},async(page,calls)=>{
 await page.getByText('Couldn’t find your location. Search for a city instead.').waitFor();
 assert.equal(await calendar(page).count(),0);
 assert.deepEqual(calls.map(c=>c.type),['local']);
}));
test('Events saved manual city wins without prompting for location',async()=>withPage({geo:'allow',manual:true},async(page,calls)=>{
 await calendar(page).getByText(/No verified listings for (?:today|this date)/).waitFor();
 assert.equal(await page.evaluate(()=>window.geoCalls||0),0);
 assert.equal(calls.find(c=>c.type==='events')?.params.get('city'),'Paris');
}));
test('Events ignores a delayed browser position after intentional city search',async()=>withPage({geo:'slow'},async(page,calls)=>{
 await page.waitForFunction(()=>typeof window.releasePosition==='function');
 await chooseParis(page);
 await page.evaluate(()=>window.releasePosition());
 await calendar(page).getByText(/No verified listings for (?:today|this date)/).waitFor();
 assert.ok(calls.every(c=>c.type!=='local'));
 assert.ok(calls.filter(c=>c.type==='events').every(c=>c.params.get('city')==='Paris'));
}));
