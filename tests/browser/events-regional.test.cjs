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
 await page.route('**/*',route=>{
  const u=new URL(route.request().url()),s=u.searchParams;
  if(u.hostname==='geocoding-api.open-meteo.com')return route.fulfill({json:{results:[
   {name:'Kuala Lumpur',admin1:'Kuala Lumpur',country:'Malaysia',country_code:'MY',timezone:'Asia/Kuala_Lumpur',latitude:3.139,longitude:101.6869},
  ]}});
  if(u.origin!==new URL(base).origin)return route.abort();
  if(u.pathname==='/api/city-guide'){guideCalls.push(s.get('mode'));return route.fulfill({json:{cities:[],places:[]}});}
  if(u.pathname==='/api/discover')return route.fulfill({json:{places:[{id:'test-kl-park',name:'Kuala Lumpur park fixture',latitude:3.139,longitude:101.6869,kind:'park'}]}});
  if(u.pathname!=='/api/events')return route.continue();
  const country=s.get('country'),month=s.get('from')?.slice(0,7);
  calls.push({country,month,city:s.get('city'),zone:s.get('zone')});
  const day=country==='SG'&&month==='2026-12'?'2026-12-19':country==='MY'&&month==='2027-02'?'2027-02-13':null;
  return route.fulfill({json:{events:day?[{id:'local-fixture',title:country==='SG'?'Singapore gardens fixture':'Kuala Lumpur concert fixture',
   start:day,end:day,venue:'Public fixture venue',category:'Culture',cost:'free',url:'https://example.com/organiser',source:'Come Alone / Meet & Mint'}]:[],
   sources:['Ticket Fairy','Come Alone / Meet & Mint'],partial:false}});
 });
 await page.goto(base+'/events');
 const search=page.getByLabel('Find event city'),find=page.getByRole('button',{name:'Find city',exact:true});
 const set=page.getByRole('button',{name:'Set travel city',exact:true});
 const agenda=page.locator('[aria-label="Selected day events"]');
 const dates=page.locator('.ww-month-picker');
 await search.fill('Singapore');await find.click();
 await set.waitFor();assert.equal(await set.count(),1);
 assert.equal(await page.getByRole('button',{name:'Add favorite city'}).count(),0);
 await set.click();
 await page.getByRole('heading',{name:'Singapore events · December 2026'}).waitFor();
 await agenda.getByText('No listings from our sources for this date.').waitFor();
 assert.match(await agenda.getByRole('link',{name:/Visit Singapore events/}).getAttribute('href'),/visitsingapore\.com/);
 assert.equal(await agenda.getByRole('link',{name:/Catch.sg/}).getAttribute('href'),'https://www.catch.sg/');
 assert.equal(await page.getByLabel('Nearby city',{exact:true}).count(),0);
 assert.equal(await page.getByRole('heading',{name:'Other things to do',exact:true}).count(),0);
 const agendaBox=await agenda.boundingBox(),dateBox=await dates.boundingBox(),card=await agenda.getByRole('region',{name:'More Singapore events'}).boundingBox();
 assert.ok(card.height<320&&card.y>=agendaBox.y&&card.y+card.height<=agendaBox.y+agendaBox.height+1);
 if(width>850)assert.ok(card.x>dateBox.x+dateBox.width);
 else assert.ok(card.y>dateBox.y+dateBox.height);
 const shotDir=process.env.REGIONAL_EVENTS_SCREENSHOTS;
 if(shotDir)await page.screenshot({path:shotDir+'/singapore-'+width+'.png',fullPage:true,animations:'disabled'});
 await agenda.getByRole('heading',{name:'Next listed dates'}).waitFor();
 await agenda.getByRole('button',{name:/19 Dec/}).click();
 const sg=agenda.getByRole('heading',{name:'Singapore gardens fixture'});
 await sg.waitFor();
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
 await agenda.getByText('No listings from our sources for this date.').waitFor();
 assert.equal(await agenda.getByRole('link',{name:/VisitKL official calendar/}).getAttribute('href'),'https://visitkl.dbkl.gov.my/web/');
 assert.equal(await agenda.getByRole('link',{name:/Warisan KL events/}).getAttribute('href'),'https://www.warisankl.my/events');
 assert.equal(await agenda.getByText('0 events',{exact:true}).count(),0);
 assert.equal(await sg.count(),0);
 assert.deepEqual(calls.at(-1),{country:'MY',month:'2026-12',city:'Kuala Lumpur, Malaysia',zone:'Asia/Kuala_Lumpur'});
 assert.equal(guideCalls.length,0);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(shotDir)await page.screenshot({path:shotDir+'/kuala-lumpur-'+width+'.png',fullPage:true,animations:'disabled'});
 const next=page.getByRole('button',{name:'Next event month'});
 await next.click();await next.click();
 await page.getByRole('heading',{name:/Kuala Lumpur, Malaysia events · February 2027/}).waitFor();
 await agenda.getByRole('button',{name:/13 Feb/}).click();
 await agenda.getByRole('heading',{name:'Kuala Lumpur concert fixture'}).waitFor();
 await page.getByRole('button',{name:'Back to today'}).click();
 await agenda.getByRole('link',{name:'Explore Kuala Lumpur'}).click();
 assert.equal(new URL(page.url()).searchParams.get('destination'),'Kuala Lumpur, Malaysia');
 await page.getByRole('heading',{name:'Kuala Lumpur park fixture'}).waitFor();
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
 await agenda.getByText('No matching listings verified for this date.').waitFor();
 assert.equal(await agenda.getByRole('link',{name:/Discover Auckland events/}).getAttribute('href'),'https://www.aucklandnz.com/events');
 assert.equal(await agenda.getByRole('heading',{name:'Auckland New Year fixture'}).count(),0);
 await agenda.getByRole('button',{name:/31 Dec/}).click();
 await agenda.getByRole('heading',{name:'Auckland New Year fixture'}).waitFor();
 await page.getByRole('button',{name:'Back to today'}).click();
 await agenda.getByRole('heading',{name:'Today',exact:true}).waitFor();
 await agenda.getByText('No matching listings verified for this date.').waitFor();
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
