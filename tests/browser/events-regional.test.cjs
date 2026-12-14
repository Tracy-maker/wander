const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');

for(const width of [390,1280])test('Singapore and Kuala Lumpur show usable daily and sparse layouts at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:830},timezoneId:'Asia/Singapore',reducedMotion:'reduce'});
 await page.clock.setFixedTime(new Date('2026-12-14T03:00:00Z'));
 await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(_ok,err){err({code:1});}}}));
 const calls=[],guideCalls=[];
 const sgSights=Array.from({length:5},(_,i)=>({id:'sg-sight-'+i,name:'Singapore sight fixture '+(i+1),kind:'garden',
  latitude:1.3521,longitude:103.8198,source:'Public fixture source',guideUrl:'https://example.com/sight',guidePhoto:{url:'https://example.com/giant.png'}}));
 await page.route('**/*',route=>{
  const u=new URL(route.request().url()),s=u.searchParams;
  if(u.hostname==='geocoding-api.open-meteo.com')return route.fulfill({json:{results:[
   {name:'Kuala Lumpur',admin1:'Kuala Lumpur',country:'Malaysia',country_code:'MY',timezone:'Asia/Kuala_Lumpur',latitude:3.139,longitude:101.6869},
  ]}});
  if(u.origin!==new URL(base).origin)return route.abort();
  if(u.pathname==='/api/city-guide'){
   guideCalls.push({mode:s.get('mode'),city:s.get('city')});
   if(s.get('city')==='Kuala Lumpur, Malaysia')return route.fulfill({status:503,json:{message:'Guide fixture offline'}});
   return route.fulfill({json:{cities:[],places:s.get('city')==='Singapore'?[...sgSights,
    {id:'wrong-city',name:'Unrelated city sight',latitude:3.139,longitude:101.6869}]:[]}});
  }
  if(u.pathname==='/api/discover')return route.fulfill({json:{places:[{id:'test-kl-park',name:'Kuala Lumpur park fixture',latitude:3.139,longitude:101.6869,kind:'park'}]}});
  if(u.pathname!=='/api/events')return route.continue();
  const country=s.get('country'),month=s.get('from')?.slice(0,7);
  calls.push({country,month,city:s.get('city'),zone:s.get('zone')});
  const day=country==='SG'&&month==='2026-12'?'2026-12-19':country==='MY'&&month==='2027-02'?'2027-02-13':null;
  const events=day?[{id:'local-fixture',title:country==='SG'?'Singapore gardens fixture':'Kuala Lumpur concert fixture',
   start:day,end:day,venue:'Public fixture venue',category:'Culture',cost:'free',url:'https://example.com/organiser',source:'Come Alone / Meet & Mint'}]:[];
  if(country==='SG'&&day)events.push(...Array.from({length:6},(_,i)=>({id:'sg-social-'+i,title:'Singapore social fixture '+i,start:day,end:day,venue:'Public fixture venue',category:'Social',cost:'paid',url:'https://example.com/social/'+i,source:'Come Alone / Meet & Mint'})));
  return route.fulfill({json:{events,sources:['Ticket Fairy','Come Alone / Meet & Mint'],partial:false}});
 });
 await page.goto(base+'/events');
 const search=page.getByLabel('Find event city'),find=page.getByRole('button',{name:'Find city',exact:true});
 const set=page.getByRole('button',{name:'Set travel city',exact:true});
 const agenda=page.locator('[aria-label="Selected day events"]');
 const dates=page.locator('.ww-month-picker');
 assert.equal(guideCalls.length,0);
 await search.fill('Singapore');await find.click();
 await set.waitFor();assert.equal(await set.count(),1);
 assert.equal(await page.getByRole('button',{name:'Add favorite city'}).count(),1);
 await set.click();
 await page.getByRole('heading',{name:'Singapore events · December 2026'}).waitFor();
 await agenda.getByText('No verified listings for today.').waitFor();
 assert.match(await agenda.getByRole('link',{name:/Visit Singapore events/}).getAttribute('href'),/visitsingapore\.com/);
 assert.equal(await agenda.getByRole('link',{name:/Catch.sg/}).getAttribute('href'),'https://www.catch.sg/');
 assert.equal(await page.getByLabel('Nearby city',{exact:true}).count(),0);
 const favorite=page.getByRole('region',{name:'YOUR FAVORITE CITY attractions'});
 await favorite.getByRole('heading',{name:'No favorite city yet'}).waitFor();
 await favorite.getByRole('button',{name:'Find a favorite city'}).click();
 assert.equal(await search.evaluate(field=>field===document.activeElement),true);
 await search.fill('Singapore');await find.click();
 await page.getByRole('button',{name:'Add favorite city',exact:true}).click();
 await favorite.getByRole('heading',{name:'Singapore',exact:true}).waitFor();
 await page.reload();
 await favorite.getByRole('heading',{name:'Singapore',exact:true}).waitFor();
 await page.getByRole('heading',{name:'Singapore events · December 2026'}).waitFor();
 assert.equal(await page.getByLabel('Nearby city',{exact:true}).count(),0);
 assert.equal(guideCalls.some(call=>call.mode==='nearby'),false);
 await favorite.getByRole('button',{name:'Remove favorite city'}).click();
 await favorite.getByRole('heading',{name:'No favorite city yet'}).waitFor();
 const sights=agenda.getByRole('region',{name:'Other things to do'});
 await sights.getByRole('heading',{name:'Singapore sight fixture 1',exact:true}).waitFor();
 const layout=await agenda.evaluate(node=>[...node.children].map(child=>child.textContent));
 assert.ok(layout.findIndex(text=>text.includes('No verified listings'))<layout.findIndex(text=>text.includes('Other things to do')));
 assert.ok(layout.findIndex(text=>text.includes('Other things to do'))<layout.findIndex(text=>text.includes('Next listed dates')));
 assert.equal(await sights.getByRole('listitem').count(),2);
 assert.equal(await sights.locator('img').count(),0);
 assert.equal(await sights.getByText('Unrelated city sight').count(),0);
 const pages=sights.getByRole('navigation',{name:'Attraction pages'});
 await pages.getByText('1–2 of 5').waitFor();
 await pages.getByRole('button',{name:'Next attractions'}).click();
 await pages.getByText('3–4 of 5').waitFor();
 await sights.getByRole('heading',{name:'Singapore sight fixture 3',exact:true}).waitFor();
 await pages.getByRole('button',{name:'Next attractions'}).click();
 await pages.getByText('5 of 5').waitFor();
 assert.equal(await sights.getByRole('listitem').count(),1);
 assert.equal(await pages.getByRole('button',{name:'Next attractions'}).isDisabled(),true);
 const directions=new URL(await sights.getByRole('link',{name:'Directions to Singapore sight fixture 5'}).getAttribute('href'));
 assert.equal(directions.searchParams.get('destination'),'1.3521,103.8198');
 await pages.getByRole('button',{name:'Previous attractions'}).click();
 await pages.getByRole('button',{name:'Previous attractions'}).click();
 await pages.getByText('1–2 of 5').waitFor();
 const agendaBox=await agenda.boundingBox(),dateBox=await dates.boundingBox(),card=await agenda.getByRole('navigation',{name:'More Singapore events'}).boundingBox();
 assert.ok(card.height<=90&&card.y>=agendaBox.y&&card.y+card.height<=agendaBox.y+agendaBox.height+1);
 if(width>850)assert.ok(card.x>dateBox.x+dateBox.width);
 else assert.ok(card.y>dateBox.y+dateBox.height);
 const shotDir=process.env.REGIONAL_EVENTS_SCREENSHOTS;
 if(shotDir)await page.screenshot({path:shotDir+'/singapore-'+width+'.png',fullPage:true,animations:'disabled'});
 await agenda.getByRole('heading',{name:'Next listed dates'}).waitFor();
 await agenda.getByRole('button',{name:/19 Dec/}).click();
 const sg=agenda.getByRole('heading',{name:'Singapore gardens fixture'});
 await sg.waitFor();
 assert.equal(await sights.count(),0);
 const filter=agenda.getByRole('combobox',{name:'Filter events'});
 assert.equal(await agenda.getByRole('combobox').count(),1);
 const listings=agenda.locator('.ww-month-agenda-list');
 assert.equal(await listings.locator('li').count(),3);
 await agenda.getByRole('button',{name:'Next daily events'}).click();
 await agenda.getByText('4–6 of 7',{exact:true}).waitFor();
 assert.equal(await listings.locator('li').count(),3);
 assert.deepEqual(await filter.locator('option').allTextContents(),['All events','Free','Paid','Check admission']);
 await filter.selectOption({label:'Paid'});
 await agenda.getByText('Showing 6 of 7 known events',{exact:true}).waitFor();
 await agenda.getByText('1–3 of 6',{exact:true}).waitFor();
 assert.equal(await sg.count(),0);
 await agenda.getByRole('button',{name:'Next daily events'}).click();
 await agenda.getByText('4–6 of 6',{exact:true}).waitFor();
 await agenda.getByRole('button',{name:'Previous daily events'}).click();
 await agenda.getByText('1–3 of 6',{exact:true}).waitFor();
 await filter.selectOption({label:'Free'});
 await sg.waitFor();
 assert.equal(await agenda.getByRole('navigation',{name:'Daily event pages'}).count(),0);
 assert.equal(await agenda.getByRole('link',{name:'Organiser website'}).getAttribute('href'),'https://example.com/organiser');
 await agenda.getByRole('button',{name:'Details for Singapore gardens fixture'}).click();
 assert.equal(await agenda.getByRole('link',{name:'View event details'}).getAttribute('href'),'https://example.com/organiser');
 await agenda.getByRole('button',{name:'Save Singapore gardens fixture'}).click();
 await agenda.getByRole('button',{name:'Unsave Singapore gardens fixture'}).waitFor();
 assert.deepEqual(calls[0],{country:'SG',month:'2026-12',city:'Singapore',zone:'Asia/Singapore'});

 await search.fill('Kuala Lumpur');await find.click();await set.waitFor();
 await page.getByText('Kuala Lumpur, Malaysia',{exact:true}).waitFor();
 assert.equal(await page.getByText('Kuala Lumpur, Kuala Lumpur, Malaysia',{exact:true}).count(),0);
 await set.click();
 await page.getByRole('heading',{name:'Kuala Lumpur, Malaysia events · December 2026'}).waitFor();
 await agenda.getByText('No verified listings for today.').waitFor();
 assert.equal(await agenda.getByRole('link',{name:/VisitKL official calendar/}).getAttribute('href'),'https://visitkl.dbkl.gov.my/web/');
 assert.equal(await agenda.getByRole('link',{name:/Warisan KL events/}).getAttribute('href'),'https://www.warisankl.my/events');
 assert.equal(await agenda.getByText('0 events',{exact:true}).count(),0);
 assert.equal(await sg.count(),0);
 assert.deepEqual(calls.at(-1),{country:'MY',month:'2026-12',city:'Kuala Lumpur, Malaysia',zone:'Asia/Kuala_Lumpur'});
 assert.ok(guideCalls.some(call=>call.mode==='attractions'&&call.city==='Singapore'));
 assert.ok(guideCalls.some(call=>call.mode==='attractions'&&call.city==='Kuala Lumpur, Malaysia'));
 assert.equal(await sights.count(),0);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(shotDir)await page.screenshot({path:shotDir+'/kuala-lumpur-'+width+'.png',fullPage:true,animations:'disabled'});
 const next=page.getByRole('button',{name:'Next event month'});
 await next.click();await next.click();
 await page.getByRole('heading',{name:/Kuala Lumpur, Malaysia events · February 2027/}).waitFor();
 await agenda.getByRole('button',{name:/13 Feb/}).click();
 await agenda.getByRole('heading',{name:'Kuala Lumpur concert fixture'}).waitFor();
 await page.getByRole('button',{name:'Back to today'}).click();
 await agenda.getByText('No verified listings for today.').waitFor();
 assert.equal(await agenda.getByRole('heading',{name:'Local event calendars'}).count(),0);
 assert.equal(await agenda.getByRole('link',{name:'Explore Kuala Lumpur'}).count(),0);
 assert.equal(await agenda.getByRole('navigation',{name:/More Kuala Lumpur events/}).getByRole('link').count(),2);
});

test('a sparse Auckland calendar leads from today to the next listed date and official directory',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1280,height:830},timezoneId:'Pacific/Auckland'});
 await page.clock.setFixedTime(new Date('2026-12-14T03:00:00Z'));
 await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(_ok,err){err({code:1});}}}));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==new URL(base).origin)return route.abort();
  if(url.pathname==='/api/city-guide')return route.fulfill({json:{cities:[],places:[]}});
  if(url.pathname!=='/api/events')return route.continue();
  assert.equal(url.searchParams.get('country'),'NZ');
  assert.equal(url.searchParams.get('zone'),'Pacific/Auckland');
  return route.fulfill({json:{events:[{id:'nz-new-years-fixture',title:'Auckland New Year fixture',start:'2026-12-31',end:'2026-12-31',
   venue:'Public fixture venue',cost:'unknown',source:'Ticket Fairy'}],sources:['Ticket Fairy'],coverage:'single-source',partial:false}});
 });
 await page.goto(base+'/events');
 await page.getByLabel('Find event city').fill('Auckland');
 await page.getByRole('button',{name:'Find city',exact:true}).click();
 await page.getByRole('button',{name:'Set travel city',exact:true}).click();
 const agenda=page.locator('[aria-label="Selected day events"]');
 await agenda.getByText('No verified listings for today.').waitFor();
 assert.equal(await agenda.getByRole('link',{name:/Discover Auckland events/}).getAttribute('href'),'https://www.aucklandnz.com/events');
 assert.equal(await agenda.getByRole('heading',{name:'Auckland New Year fixture'}).count(),0);
 await agenda.getByRole('button',{name:/31 Dec/}).click();
 await agenda.getByRole('heading',{name:'Auckland New Year fixture'}).waitFor();
 await page.getByRole('button',{name:'Back to today'}).click();
 await agenda.getByRole('heading',{name:'Today',exact:true}).waitFor();
 await agenda.getByText('No verified listings for today.').waitFor();
});

test('New Zealand country search offers multiple cities and Pacific coverage stays city-aware',async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
 const p=await b.newPage({viewport:{width:390,height:840},timezoneId:'Pacific/Auckland'});
 await p.clock.setFixedTime(new Date('2026-12-14T03:00:00Z'));
 await p.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(_ok,err){err({code:1});}}}));
 const requests=[];
 await p.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='geocoding-api.open-meteo.com')return r.fulfill({json:{results:[{name:'Suva',admin1:'Central',country:'Fiji',country_code:'FJ',timezone:'Pacific/Fiji',latitude:-18.1416,longitude:178.4419}]}});
  if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname==='/api/events'){requests.push([u.searchParams.get('country'),u.searchParams.get('zone')]);return r.fulfill({json:{events:[],sources:['Ticket Fairy'],coverage:'single-source'}});}
  return r.continue();
 });
 await p.goto(base+'/events');
 const input=p.getByLabel('Find event city'),find=p.getByRole('button',{name:'Find city',exact:true}),agenda=p.locator('[aria-label="Selected day events"]');
 await input.fill('New Zealand');await find.click();
 const options=p.getByRole('region',{name:'Matching cities',exact:true});
 assert.ok(await options.getByRole('button',{name:'Set travel city',exact:true}).count()>=10);
 await options.locator('.ww-city-result').filter({hasText:'Christchurch'}).getByRole('button',{name:'Set travel city',exact:true}).click();
 await agenda.getByRole('link',{name:/ChristchurchNZ events/}).waitFor();
 assert.equal(new URL(await agenda.getByRole('link',{name:'Explore Christchurch'}).getAttribute('href'),base).searchParams.get('destination'),'Christchurch');
 assert.deepEqual(requests.at(-1),['NZ','Pacific/Auckland']);
 await input.fill('Suva');await find.click();
 await p.getByRole('button',{name:'Set travel city',exact:true}).click();
 await agenda.getByRole('link',{name:/Tourism Fiji events/}).waitFor();
 assert.deepEqual(requests.at(-1),['FJ','Pacific/Fiji']);
 assert.equal(await p.getByRole('heading',{name:'Other things to do',exact:true}).count(),0);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

test('a slow attraction response cannot appear after switching travel cities',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:810}});
 await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(_ok,err){err({code:1});}}}));
 let singaporeSeen,releaseSingapore,singaporeDone;
 const requested=new Promise(resolve=>{singaporeSeen=resolve;});
 const release=new Promise(resolve=>{releaseSingapore=resolve;});
 const completed=new Promise(resolve=>{singaporeDone=resolve;});
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='geocoding-api.open-meteo.com')return route.fulfill({json:{results:[
   {name:'Kuala Lumpur',admin1:'Kuala Lumpur',country:'Malaysia',country_code:'MY',timezone:'Asia/Kuala_Lumpur',latitude:3.139,longitude:101.6869},
  ]}});
  if(url.origin!==new URL(base).origin)return route.abort();
  if(url.pathname==='/api/events')return route.fulfill({json:{events:[],sources:['Ticket Fairy'],coverage:'single-source'}});
  if(url.pathname!=='/api/city-guide'||url.searchParams.get('mode')!=='attractions')return route.continue();
  if(url.searchParams.get('city')==='Singapore'){
   singaporeSeen();await release;
   try{await route.fulfill({json:{places:[{id:'old-sg',name:'Delayed Singapore fixture',latitude:1.3521,longitude:103.8198}]}});}
   catch{/* The old fetch is intentionally aborted on city change. */}
   finally{singaporeDone();}
   return;
  }
  return route.fulfill({json:{places:[{id:'new-kl',name:'Fresh Kuala Lumpur fixture',latitude:3.139,longitude:101.6869}]}});
 });
 const agenda=page.locator('[aria-label="Selected day events"]');
 const search=page.getByLabel('Find event city'),find=page.getByRole('button',{name:'Find city',exact:true}),set=page.getByRole('button',{name:'Set travel city',exact:true});
 await page.goto(base+'/events');
 await search.fill('Singapore');await find.click();await set.click();await requested;
 await search.fill('Kuala Lumpur');await find.click();await set.click();
 await agenda.getByRole('heading',{name:'Fresh Kuala Lumpur fixture'}).waitFor();
 releaseSingapore();await completed;
 assert.equal(await agenda.getByRole('heading',{name:'Delayed Singapore fixture'}).count(),0);
 await agenda.getByRole('link',{name:/VisitKL official calendar/}).waitFor();
});


for(const width of [390,1280])test('Bangkok and Auckland preserve Nearby and Favorite City without expanding the calendar at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:830},hasTouch:width===390,reducedMotion:'reduce'});
 await page.clock.setFixedTime(new Date('2026-12-14T03:00:00Z'));
 await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(_ok,err){err({code:1});}}}));
 const bangkok={name:'Bangkok',admin1:'Bangkok',country:'Thailand',country_code:'TH',timezone:'Asia/Bangkok',latitude:13.7563,longitude:100.5018};
 const cityCalls=[];
 await page.route('**/*',route=>{
  const url=new URL(route.request().url()),params=url.searchParams;
  if(url.hostname==='geocoding-api.open-meteo.com')return route.fulfill({json:{results:[bangkok]}});
  if(url.origin!==new URL(base).origin)return route.abort();
  if(url.pathname==='/api/events')return route.fulfill({json:{events:[],sources:['Ticket Fairy'],coverage:'single-source'}});
  if(url.pathname!=='/api/city-guide')return route.continue();
  const mode=params.get('mode'),city=params.get('city');
  cityCalls.push({mode,city});
  if(mode==='nearby'){
   return route.fulfill({json:{cities:params.get('zone')==='Asia/Bangkok'?
    [{name:'Nonthaburi',country:'TH',zone:'Asia/Bangkok',lat:13.8591,lng:100.5217},
     {name:'Samut Prakan',country:'TH',zone:'Asia/Bangkok',lat:13.5991,lng:100.5998}]:[]}});
  }
  const lat=Number(params.get('lat')),lng=Number(params.get('lng'));
  return route.fulfill({json:{places:Array.from({length:5},(_,i)=>({id:'sight-'+i,name:city+' sight fixture '+(i+1),
   kind:'garden',latitude:lat,longitude:lng,source:'Public test fixture',guidePhoto:{url:'https://example.invalid/test-photo.png'}}))}});
 });
 await page.goto(base+'/events');
 const search=page.getByLabel('Find event city'),find=page.getByRole('button',{name:'Find city',exact:true});
 const set=page.getByRole('button',{name:'Set travel city',exact:true}),add=page.getByRole('button',{name:'Add favorite city',exact:true});
 const calendar=page.getByRole('region',{name:'Travel city monthly events calendar'});
 const agenda=calendar.locator('[aria-label="Selected day events"]');
 const sights=agenda.getByRole('region',{name:'Other things to do'});
 const nearby=page.getByRole('region',{name:'NEARBY CITY attractions'});
 const favorite=page.getByRole('region',{name:'YOUR FAVORITE CITY attractions'});
 const empty=favorite.getByRole('heading',{name:'No favorite city yet'});
 await empty.waitFor();
 await search.fill('Bangkok');await find.click();await set.click();
 await calendar.getByRole('heading',{name:/^Bangkok, Thailand events/}).waitFor();
 await agenda.getByRole('link',{name:/Visit Bangkok events/}).waitFor();
 await sights.getByRole('heading',{name:'Bangkok, Thailand sight fixture 1'}).waitFor();
 assert.equal(await sights.getByRole('listitem').count(),2);
 assert.equal(await sights.locator('img').count(),0);
 const dateBox=await calendar.locator('.ww-month-picker').boundingBox(),sightBox=await sights.boundingBox();
 assert.ok(sightBox.height<320);
 if(width>850)assert.ok(sightBox.x>dateBox.x+dateBox.width);
 else assert.ok(sightBox.y>dateBox.y+dateBox.height);
 await sights.getByRole('button',{name:'Next attractions'}).click();
 await sights.getByRole('heading',{name:'Bangkok, Thailand sight fixture 3'}).waitFor();
 await nearby.getByRole('heading',{name:'Nonthaburi',exact:true}).waitFor();
 assert.ok(await empty.isVisible());
 assert.ok((await favorite.boundingBox()).y-(await nearby.boundingBox()).y<280,'The idle Nearby guide does not push the Favorite guide away.');
 assert.equal(await nearby.locator('article').count(),0);
 const towns=nearby.getByRole('combobox',{name:'Nearby city'});
 await towns.selectOption(await towns.locator('option').filter({hasText:'Samut Prakan'}).getAttribute('value'));
 await nearby.getByRole('heading',{name:'Samut Prakan',exact:true}).waitFor();
 await nearby.getByText('View recommended places',{exact:true}).click();
 await nearby.getByRole('heading',{name:'Samut Prakan sight fixture 1',exact:true}).waitFor();
 assert.ok(cityCalls.some(call=>call.mode==='attractions'&&call.city==='Samut Prakan'));
 await nearby.getByText('View recommended places',{exact:true}).click();
 await nearby.locator('article').first().waitFor({state:'detached'});
 const shotDir=process.env.REGIONAL_EVENTS_SCREENSHOTS;
 if(shotDir)await page.screenshot({path:shotDir+'/bangkok-cards-'+width+'.png',fullPage:true,animations:'disabled'});
 await favorite.getByRole('button',{name:'Find a favorite city'}).click();
 assert.equal(await search.evaluate(field=>field===document.activeElement),true);
 await search.fill('Auckland');await find.click();await add.click();
 await favorite.getByRole('heading',{name:'Auckland',exact:true}).waitFor();
 await calendar.getByRole('heading',{name:/^Bangkok, Thailand events/}).waitFor();
 await favorite.getByText('View recommended places',{exact:true}).click();
 await favorite.getByRole('heading',{name:'Auckland sight fixture 1',exact:true}).waitFor();
 await search.fill('Auckland');await find.click();await set.click();
 await calendar.getByRole('heading',{name:/^Auckland events/}).waitFor();
 await agenda.getByRole('link',{name:/Discover Auckland events/}).waitFor();
 await nearby.getByRole('combobox',{name:'Nearby city'}).locator('option').filter({hasText:'Hamilton'}).waitFor({state:'attached'});
 await favorite.getByRole('heading',{name:'Auckland',exact:true}).waitFor();
 await page.reload();await favorite.getByRole('heading',{name:'Auckland',exact:true}).waitFor();
 await favorite.getByRole('button',{name:'Remove favorite city'}).click();await empty.waitFor();
 await page.reload();
 await empty.waitFor();
 await calendar.getByRole('heading',{name:/^Auckland events/}).waitFor();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});
