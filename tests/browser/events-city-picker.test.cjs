const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
const origin=new URL(base).origin;
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');

async function withEvents(width,run){
 const narrow=width===320;
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage({viewport:{width,height:narrow?667:900},hasTouch:narrow,isMobile:narrow});
  await page.addInitScript(()=>{
   Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(_ok,failed){failed({code:1});}}});
   const nativeFetch=window.fetch;
   // Deliberately complete a stale request even after abort: a late response must be ignored.
   window.fetch=(input,opts)=>{
    const url=new URL(String(input),window.location.origin);
    if(url.hostname==='geocoding-api.open-meteo.com'&&url.searchParams.get('name')==='Fixture Late City'){
     opts?.signal?.addEventListener('abort',()=>{window.fixtureSearchAborted=true;});
     return new Promise(resolve=>{window.finishFixtureCitySearch=()=>resolve(new Response(JSON.stringify({results:[{
      name:'Fixture Late City',country:'Germany',country_code:'DE',latitude:52.52,longitude:13.4,timezone:'Europe/Berlin'
     }]}),{headers:{'Content-Type':'application/json'}}));});
    }
    return nativeFetch(input,opts);
   };
  });
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.pathname==='/api/events')return route.fulfill({json:{events:[]}});
   if(url.pathname==='/api/city-guide')return route.fulfill({json:url.searchParams.get('mode')==='nearby'?{cities:[]}:{places:[]}});
   return url.origin===origin?route.continue():route.abort();
  });
  await page.goto(base+'/events');
  await run(page,narrow);
 }finally{await browser.close();}
}
const results=page=>page.locator('.ww-city-result');
const picker=page=>page.getByLabel('Find event city');
const calendar=page=>page.getByRole('region',{name:'Travel city monthly events calendar'});

for(const width of [320,1280]){
 test(`editing the Events city removes stale choices and restores focus when chosen (${width}px)`,()=>withEvents(width,async(page,narrow)=>{
  await picker(page).fill('Paris');await picker(page).press('Enter');
  const paris=results(page).filter({hasText:'Paris'});
  const setParis=paris.getByRole('button',{name:'Set travel city',exact:true});
  await setParis.waitFor();
  const description=await setParis.getAttribute('aria-describedby');
  assert.match(await page.locator(`[id="${description}"]`).innerText(),/Paris/);
  await picker(page).fill('Tokyo');
  assert.equal(await setParis.count(),0,'Editing the draft does not leave the previous result clickable.');
  await picker(page).press('Enter');
  const setTokyo=results(page).filter({hasText:'Tokyo'}).getByRole('button',{name:'Set travel city',exact:true});
  if(narrow)await setTokyo.tap();else{await setTokyo.focus();await page.keyboard.press('Enter');}
  const title=calendar(page).getByRole('heading',{name:/^Tokyo, Japan ·/});
  await title.waitFor();
  assert.equal(await title.evaluate(el=>el===document.activeElement),true);
  await page.keyboard.press('Tab');
  assert.equal(await calendar(page).getByLabel('Previous event month').evaluate(el=>el===document.activeElement),true);

  await picker(page).fill('Paris');await picker(page).press('Enter');
  assert.equal(await results(page).getByRole('button',{name:'Add favorite city'}).count(),0);
  const selectParis=results(page).filter({hasText:'Paris'}).getByRole('button',{name:'Set travel city',exact:true});
  if(narrow)await selectParis.tap();else{await selectParis.focus();await page.keyboard.press('Enter');}
  const parisHeading=calendar(page).getByRole('heading',{name:/^Paris, France ·/});
  await parisHeading.waitFor();
  assert.equal(await parisHeading.evaluate(el=>el===document.activeElement),true);
  assert.equal(await title.count(),0);
 }));
}

test('a delayed old Events search is aborted and cannot replace the newer results',()=>withEvents(390,async page=>{
 await picker(page).fill('Fixture Late City');await picker(page).press('Enter');
 await page.waitForFunction(()=>typeof window.finishFixtureCitySearch==='function');
 await picker(page).fill('Tokyo');
 assert.equal(await page.evaluate(()=>window.fixtureSearchAborted),true);
 assert.equal(await page.getByRole('button',{name:'Find city',exact:true}).isEnabled(),true);
 await picker(page).press('Enter');
 await results(page).filter({hasText:'Tokyo'}).waitFor();
 await page.evaluate(async()=>{
  window.finishFixtureCitySearch();
  // Wait for the real fetch consumer to finish decoding the injected response.
  await new Promise(resolve=>setTimeout(resolve,50));
 });
 assert.equal(await results(page).filter({hasText:'Fixture Late City'}).count(),0);
 assert.equal(await results(page).filter({hasText:'Tokyo'}).count(),1);
}));

test('only explicit Events Retry asks to refresh the same month',()=>withEvents(390,async page=>{
 const requests=[];
 // Later registered route overrides the default Event feed in the shared browser fixture.
 await page.route('**/api/events?**',route=>{
  const params=new URL(route.request().url()).searchParams;
  requests.push({from:params.get('from'),to:params.get('to'),refresh:params.get('refresh')});
  return route.fulfill({json:{events:[],partial:true}});
 });
 await page.clock.setFixedTime(new Date('2026-12-14T10:00:00Z'));
 await picker(page).fill('Paris');await picker(page).press('Enter');
 await results(page).getByRole('button',{name:'Set travel city',exact:true}).click();
 const list=calendar(page),retry=list.getByRole('button',{name:'Retry event listings',exact:true});
 await retry.waitFor();
 assert.deepEqual(requests[0],{from:'2026-12-01',to:'2026-12-31',refresh:null});
 await retry.click();
 await retry.waitFor();
 assert.deepEqual(requests[1],{from:'2026-12-01',to:'2026-12-31',refresh:'1'});
 await list.getByLabel('Next event month').click();
 await retry.waitFor();
 assert.deepEqual(requests[2],{from:'2027-01-01',to:'2027-01-31',refresh:null});
 await list.getByLabel('Previous event month').click();
 await retry.waitFor();
 assert.deepEqual(requests[3],{from:'2026-12-01',to:'2026-12-31',refresh:null});
}));

test('the stacked Events layout jumps to the selected day, even when there are no events',()=>withEvents(320,async page=>{
 await page.clock.setFixedTime(new Date('2026-12-14T10:00:00Z'));
 await picker(page).fill('Paris');await picker(page).press('Enter');
 await results(page).getByRole('button',{name:'Set travel city',exact:true}).tap();
 const list=calendar(page);
 const emptyDate=list.getByRole('button',{name:'2026-12-12 · 0 listed events',exact:true});
 await emptyDate.tap();
 const agenda=list.getByRole('heading',{name:/Saturday.*12 December/});
 await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
 const scrollBefore=await page.evaluate(()=>window.scrollY);
 assert.ok(await agenda.evaluate(el=>el.getBoundingClientRect().top>innerHeight),'With a stacked calendar the changed list is below the fold.');
 await list.getByRole('button',{name:'View selected day’s events',exact:true}).tap();
 assert.ok(await page.evaluate(()=>window.scrollY)>scrollBefore);
 assert.equal(await agenda.evaluate(el=>el===document.activeElement),true);
 assert.equal(await emptyDate.getAttribute('aria-pressed'),'true');
 await list.getByText('No verified listings for this date.',{exact:true}).waitFor();
 await page.setViewportSize({width:1280,height:900});
 assert.equal(await list.getByRole('button',{name:'View selected day’s events',exact:true}).isVisible(),false);
}));
