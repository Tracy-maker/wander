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
 assert.equal(await page.getByRole('button',{name:'Add favorite city'}).count(),0);
 await set.click();
 await page.getByRole('heading',{name:'Singapore, Singapore · December 2026'}).waitFor();
 await agenda.getByText('No verified listings for today.').waitFor();
 assert.match(await agenda.getByRole('link',{name:/Visit Singapore events/}).getAttribute('href'),/visitsingapore\.com/);
 assert.equal(await agenda.getByRole('link',{name:/Catch.sg/}).getAttribute('href'),'https://www.catch.sg/');
 const resources=agenda.getByRole('navigation',{name:'More Singapore events'});
 await resources.getByRole('heading',{name:'Explore local calendars',exact:true}).waitFor();
 assert.equal(await resources.getByRole('link',{name:'CC BY 4.0',exact:true}).count(),0);
 const credits=agenda.locator('.ww-agenda-source-notes');
 await credits.getByText('Listing sources',{exact:true}).waitFor();
 assert.match(await credits.getByRole('link',{name:'CC BY 4.0',exact:true}).getAttribute('href'),/creativecommons.org/);
 assert.ok((await credits.boundingBox()).y>(await resources.boundingBox()).y);

 assert.equal(await page.getByLabel('Nearby city',{exact:true}).count(),0);
 await page.reload();
 await page.getByRole('heading',{name:'Singapore, Singapore · December 2026'}).waitFor();
 assert.equal(await page.getByLabel('Nearby city',{exact:true}).count(),0);
 assert.equal(guideCalls.some(call=>call.mode==='nearby'),false);
 assert.equal(await page.getByText('Your favorite city',{exact:true}).count(),0);
 const sights=agenda.getByRole('region',{name:'Other things to do'});
 await sights.getByRole('heading',{name:'Singapore sight fixture 1',exact:true}).waitFor();
 const layout=await agenda.evaluate(node=>[...node.children].map(child=>child.textContent));
 assert.ok(layout.findIndex(text=>text.includes('No verified listings'))<layout.findIndex(text=>text.includes('Other things to do')));
 assert.equal(await agenda.getByRole('heading',{name:'Next listed dates'}).count(),0);
 assert.equal(await sights.getByRole('listitem').count(),3);
 assert.ok(await sights.locator('ul').evaluate(el=>parseFloat(getComputedStyle(el).rowGap)>=12));
 assert.equal(await sights.locator('img').count(),0);
 assert.equal(await sights.getByText('Unrelated city sight').count(),0);
 const pages=sights.getByRole('navigation',{name:'Attraction pages'});
 await pages.getByText('1–3 of 5').waitFor();
 await pages.getByRole('button',{name:'Next attractions'}).click();
 await pages.getByText('4–5 of 5').waitFor();
 await sights.getByRole('heading',{name:'Singapore sight fixture 4',exact:true}).waitFor();
 assert.equal(await sights.getByRole('listitem').count(),2);
 assert.equal(await pages.getByRole('button',{name:'Next attractions'}).isDisabled(),true);
 const directions=new URL(await sights.getByRole('link',{name:'Directions to Singapore sight fixture 5'}).getAttribute('href'));
 assert.equal(directions.searchParams.get('destination'),'1.3521,103.8198');
 await pages.getByRole('button',{name:'Previous attractions'}).click();
 await pages.getByText('1–3 of 5').waitFor();
 const agendaBox=await agenda.boundingBox(),dateBox=await dates.boundingBox(),card=await agenda.getByRole('navigation',{name:'More Singapore events'}).boundingBox();
 assert.ok(card.height<=90&&card.y>=agendaBox.y&&card.y+card.height<=agendaBox.y+agendaBox.height+1);
 const calendarColumn=await page.locator('.ww-month-left').boundingBox();
 assert.equal(await page.locator('.ww-calendar-nearby').count(),0);
 if(width>850){
  assert.ok(agendaBox.x>=calendarColumn.x+calendarColumn.width,'events use the right column when there is no nearby city');
  assert.ok(Math.abs(agendaBox.y-calendarColumn.y)<=1,'calendar and selected day align at the top');
  assert.ok(Math.abs(agendaBox.width-calendarColumn.width)<=1,'no empty third column');
 }else{
  assert.ok(card.y>dateBox.y+dateBox.height);
  assert.ok(Math.abs(agendaBox.x-dateBox.x)<=1);
 }
 const shotDir=process.env.REGIONAL_EVENTS_SCREENSHOTS;
 if(shotDir)await page.screenshot({path:shotDir+'/singapore-'+width+'.png',fullPage:true,animations:'disabled'});
 await dates.getByRole('button',{name:/^2026-12-25 · .*Christmas Day/}).click();
 await agenda.getByRole('heading',{name:'Christmas Day',exact:true}).waitFor();
 await agenda.getByText('No verified listings for this date.',{exact:true}).waitFor();
 assert.equal(await page.locator('.ww-calendar-nearby').count(),0);
 await dates.getByRole('button',{name:/^2026-12-19 · /}).click();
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
 await page.getByRole('heading',{name:'Kuala Lumpur, Malaysia · December 2026'}).waitFor();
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
 await page.getByRole('heading',{name:/Kuala Lumpur, Malaysia · February 2027/}).waitFor();
 await dates.getByRole('button',{name:/^2027-02-13 · /}).click();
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
 await page.getByRole('button',{name:/^2026-12-31 · /}).click();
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
 assert.equal(await agenda.getByRole('link',{name:/ChristchurchNZ events/}).getAttribute('href'),'https://www.christchurchnz.com/visit/whats-on');
 assert.equal(await agenda.getByRole('link',{name:'Explore Christchurch'}).count(),0);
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


for(const width of [320,390,1280])test('Bangkok and Auckland show three aligned Nearby rows with readable details at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:830},hasTouch:width<600,reducedMotion:'reduce'});
 await page.clock.setFixedTime(new Date('2026-12-14T03:00:00Z'));
 await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(_ok,err){err({code:1});}}}));
 const bangkok={name:'Bangkok',admin1:'Bangkok',country:'Thailand',country_code:'TH',timezone:'Asia/Bangkok',latitude:13.7563,longitude:100.5018};
 const longTitle='The River Conservation Museum, Regional Historical Collection, Traditional Gardens and Cultural Heritage Centre for Archaeology, Landscape Interpretation, Ecological Restoration, Architectural Conservation, Waterways and Community Arts';
 const longAddress='56–74 Regional Historical Conservation Drive, behind the harbour and heritage precinct';
 const cityCalls=[];
 await page.route('**/*',route=>{
  const url=new URL(route.request().url()),params=url.searchParams;
  if(url.href==='https://example.invalid/credited-photo.png')return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64')});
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
  return route.fulfill({json:{places:Array.from({length:8},(_,i)=>({id:'sight-'+i,name:i===2&&city==='Nonthaburi'?longTitle:city+' sight fixture '+(i+1),
   kind:'garden',latitude:lat,longitude:lng,source:'Public test fixture',
   ...(i===0?{officialWebsite:'https://example.invalid/official',hours:'Mo-Su 09:00-17:00',guidePhoto:{url:'https://example.invalid/credited-photo.png',source:'https://example.invalid/credit',author:'Test photographer',license:'CC BY 4.0'}}:i===1?{hours:'unknown',guidePhoto:{url:'https://example.invalid/uncredited.png'}}:i===2?{address:longAddress,officialWebsite:'https://example.invalid/museum',guidePhoto:{url:'https://example.invalid/failed-photo.png',source:'https://example.invalid/credit',author:'Test photographer',license:'CC BY-SA 4.0'}}:{})}))}});
 });
 await page.goto(base+'/events');
 const search=page.getByLabel('Find event city'),find=page.getByRole('button',{name:'Find city',exact:true});
 const set=page.getByRole('button',{name:'Set travel city',exact:true});
 const calendar=page.getByRole('region',{name:'Travel city monthly events calendar'});
 const agenda=calendar.locator('[aria-label="Selected day events"]');
 const sights=agenda.getByRole('region',{name:'Other things to do'});
 const nearby=page.getByRole('complementary',{name:'NEARBY CITY attractions'});
 await search.fill('Bangkok');await find.click();await set.click();
 await calendar.getByRole('heading',{name:/^Bangkok, Thailand ·/}).waitFor();
 await agenda.getByRole('link',{name:/Visit Bangkok events/}).waitFor();
 await sights.getByRole('heading',{name:'Bangkok, Thailand sight fixture 1'}).waitFor();
 assert.equal(await sights.getByRole('listitem').count(),2);
 assert.equal(await sights.locator('img').count(),0);
 const dateBox=await calendar.locator('.ww-month-picker').boundingBox(),sightBox=await sights.boundingBox();
 assert.ok(sightBox.height<(width<851?440:320),'two compact attractions remain bounded while mobile copy can wrap: '+sightBox.height);
 if(width<851)assert.ok(sightBox.y>dateBox.y+dateBox.height);
 else assert.ok(sightBox.x>=dateBox.x+dateBox.width,'the day stays next to the calendar');
 await sights.getByRole('button',{name:'Next attractions'}).click();
 await sights.getByRole('heading',{name:'Bangkok, Thailand sight fixture 3'}).waitFor();
 await nearby.getByRole('heading',{name:'Nearby City',exact:true}).waitFor();
 await nearby.getByRole('heading',{name:'Nonthaburi sight fixture 1',exact:true}).waitFor();
 const [nearBox,agendaBox,calendarPanel,flow]=await Promise.all([nearby.boundingBox(),agenda.boundingBox(),calendar.locator('.ww-month-picker').boundingBox(),calendar.locator('.ww-calendar-flow').boundingBox()]);
 if(width>850)assert.ok(agendaBox.x>calendarPanel.x+calendarPanel.width,'Today is to the right of the calendar');
 else assert.ok(agendaBox.y>=calendarPanel.y+calendarPanel.height,'mobile keeps the day below the calendar');
 assert.ok(nearBox.y>=flow.y+flow.height-1&&Math.abs(nearBox.width-flow.width)<2,'Nearby spans the full width below both columns');
 await nearby.getByRole('img',{name:'Nonthaburi sight fixture 1'}).waitFor();
 await nearby.getByRole('article',{name:longTitle,exact:true}).locator('.ww-nearby-image').waitFor({state:'detached'});
 const positions=await nearby.locator('article').evaluateAll(cards=>cards.map(el=>{
  const card=el.getBoundingClientRect(),photo=el.querySelector('.ww-nearby-image')?.getBoundingClientRect();
  const copy=el.querySelector('.ww-nearby-sight-copy').getBoundingClientRect();
  const action=el.querySelector('.ww-card-action-row').getBoundingClientRect();
  const buttons=Array.from(el.querySelectorAll('.ww-card-action-row > :is(a,button)')).map(button=>{
   const rect=button.getBoundingClientRect();
   return {x:rect.x,y:rect.y-card.y,height:rect.height,width:rect.width};
  });
  return {x:card.x,y:card.y,width:card.width,height:card.height,photoX:photo?.x,photoRatio:photo&&(photo.width/photo.height),copyRight:copy.right,buttonY:action.y-card.y,buttons};
 }));
 assert.equal(positions.length,3);
 for(const [index,card] of positions.entries()){
  assert.equal(card.x,positions[0].x);
  assert.ok(card.width>nearBox.width-34,'full-width row');
  if(index===0){
   assert.ok(card.photoX>=card.copyRight,'a credited photo is displayed beside the copy');
   assert.ok(Math.abs(card.photoRatio-16/9)<.02);
  }else{
   assert.equal(card.photoX,undefined,'missing, uncredited and failed media reserve no image column');
   assert.ok(card.copyRight>=card.x+card.width-14,'text uses the reclaimed width');
  }
  assert.ok(Math.abs(card.height-positions[0].height)<1&&Math.abs(card.buttonY-positions[0].buttonY)<1,'short and long titles reserve the same button and card positions');
  assert.ok(index===0||card.y>positions[index-1].y+positions[index-1].height);
 }
 assert.ok(positions[0].buttons.every(button=>button.height>=44&&button.width>=44),'controls remain fully tappable');
 const numberOfRows=new Set(positions[0].buttons.map(button=>button.y)).size;
 assert.equal(numberOfRows,width===1280?1:2);
 assert.deepEqual(positions[0].buttons,positions[2].buttons,'all action slots line up, including the long-name card');
 assert.deepEqual(positions[1].buttons,positions[0].buttons,'a missing website does not move other actions');
 const noSite=nearby.getByRole('article',{name:'Nonthaburi sight fixture 2',exact:true});
 assert.equal(await noSite.getByRole('link',{name:'Website'}).count(),0,'avoid inventing an unofficial website');
 assert.equal(await noSite.getByRole('button',{name:'Website unavailable'}).isDisabled(),true);
 assert.equal(await nearby.locator('article').count(),3);
 assert.equal(await nearby.locator('img').count(),1);
 assert.equal(await nearby.getByRole('img',{name:'Scenic illustration, not a site photo'}).count(),0);
 const firstCard=nearby.locator('article').first();
 const longCard=nearby.getByRole('article',{name:longTitle,exact:true});
 const longHeading=longCard.getByRole('heading',{name:longTitle,exact:true});
 assert.equal(await longHeading.getAttribute('title'),longTitle);
 assert.ok(await longHeading.evaluate(el=>el.clientHeight<=2*parseFloat(getComputedStyle(el).lineHeight)+1));
 assert.equal(await firstCard.getByRole('link',{name:'Website'}).getAttribute('href'),'https://example.invalid/official');
 assert.match(await firstCard.getByRole('link',{name:'Directions'}).getAttribute('href'),/^https:\/\/www\.google\.com\/maps\/search\//);
 await longCard.getByRole('button',{name:'Details',exact:true}).click();
 await longCard.locator('.ww-nearby-full-name').getByText(longTitle,{exact:true}).waitFor();
 await longCard.locator('.ww-nearby-details').getByText(longAddress,{exact:true}).waitFor();
 await longCard.getByRole('button',{name:'Details',exact:true}).click();
 const shotDir=process.env.REGIONAL_EVENTS_SCREENSHOTS;
 if(shotDir)await nearby.screenshot({path:shotDir+'/nearby-rows-'+width+'.png',animations:'disabled'});
 const save=firstCard.getByRole('button',{name:'Save Nonthaburi sight fixture 1',exact:true});
 await save.click();
 await firstCard.getByRole('button',{name:'Unsave Nonthaburi sight fixture 1',exact:true}).click();
 assert.equal(await firstCard.getByText(/Photo credit/i).count(),0);
 const credit=firstCard.getByRole('link',{name:'Test photographer'});
 assert.equal(await credit.count(),0);
 await firstCard.getByRole('button',{name:'Details',exact:true}).click();
 await credit.waitFor();
 await firstCard.getByText('Hours: Mo-Su 09:00-17:00',{exact:true}).waitFor();
 await firstCard.getByRole('button',{name:'Details',exact:true}).click();
 const towns=nearby.getByRole('combobox',{name:'Nearby city'});
 await towns.selectOption(await towns.locator('option').filter({hasText:'Samut Prakan'}).getAttribute('value'));
 await nearby.getByRole('heading',{name:'Samut Prakan sight fixture 1',exact:true}).waitFor();
 assert.ok(cityCalls.some(call=>call.mode==='attractions'&&call.city==='Samut Prakan'));
 const pages=nearby.getByRole('navigation',{name:'Nearby places pages'});
 await pages.getByText('1–3 of 8',{exact:true}).waitFor();
 await pages.getByRole('button',{name:'Next nearby places'}).click();
 await pages.getByText('4–6 of 8',{exact:true}).waitFor();
 await nearby.getByRole('heading',{name:'Samut Prakan sight fixture 4',exact:true}).waitFor();
 assert.equal(await nearby.locator('article').count(),3);
 const afterPaging=await agenda.boundingBox();
 assert.ok(Math.abs(agendaBox.height-afterPaging.height)<2,'the right-side page does not stretch Today');
 await pages.getByRole('button',{name:'Previous nearby places'}).click();
 await nearby.getByRole('heading',{name:'Samut Prakan sight fixture 1',exact:true}).waitFor();
 if(shotDir)await page.screenshot({path:shotDir+'/bangkok-cards-'+width+'.png',fullPage:true,animations:'disabled'});
 await search.fill('Auckland');await find.click();await set.click();
 await calendar.getByRole('heading',{name:'Auckland, New Zealand · December 2026',exact:true}).waitFor();
 await agenda.getByRole('link',{name:/Discover Auckland events/}).waitFor();
 await nearby.getByRole('combobox',{name:'Nearby city'}).locator('option').filter({hasText:'Hamilton'}).waitFor({state:'attached'});
 const whangarei=nearby.getByRole('combobox',{name:'Nearby city'}).locator('option').filter({hasText:'Whangarei'});
 await whangarei.waitFor({state:'attached'});
 await nearby.getByRole('combobox',{name:'Nearby city'}).selectOption(await whangarei.getAttribute('value'));
 await nearby.getByRole('heading',{name:'Whangarei sight fixture 1',exact:true}).waitFor();
 assert.equal(await nearby.getByRole('article').count(),3);
 await nearby.getByRole('button',{name:'Next nearby places'}).click();
 await nearby.getByRole('heading',{name:'Whangarei sight fixture 4',exact:true}).waitFor();
 assert.equal(await page.getByText('Your favorite city',{exact:true}).count(),0);
 await page.reload();
 await calendar.getByRole('heading',{name:'Auckland, New Zealand · December 2026',exact:true}).waitFor();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

test('Agenda identifies Dalian as being in China on mobile and desktop',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:830},timezoneId:'Asia/Shanghai'});
  await page.clock.setFixedTime(new Date('2026-12-15T03:00:00Z'));
  await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(_ok,err){err({code:1});}}}));
  await page.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.origin!==new URL(base).origin)return route.abort();
   if(u.pathname==='/api/events')return route.fulfill({json:{events:[],sources:['Ticket Fairy']}});
   if(u.pathname==='/api/city-guide')return route.fulfill({json:{cities:[],places:[]}});
   if(u.pathname==='/api/discover')return route.fulfill({json:{places:[]}});
   return route.continue();
  });
  await page.goto(base+'/events');
  await page.getByLabel('Find event city').fill('Dalian');
  await page.getByRole('button',{name:'Find city',exact:true}).click();
  await page.getByRole('button',{name:'Set travel city',exact:true}).click();
  await page.getByRole('heading',{name:'Dalian, China · December 2026',exact:true}).waitFor({timeout:8000});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.close();
 }
});
