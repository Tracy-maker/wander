const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');

for(const width of [320,390,1280])test('local holiday markers and holiday details coexist with events and survive network failure at '+width,async t=>{
 const browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width,height:840},timezoneId:'Australia/Melbourne'});
 const perthQueries=[];
 await p.clock.setFixedTime(new Date('2027-04-25T02:00:00Z'));
 await p.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(_ok,err){err({code:1});}}}));
 await p.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname==='/api/city-guide')return r.fulfill({json:{cities:[],places:[]}});
  if(u.pathname==='/api/events'){
   const name=u.searchParams.get('city');
   if(name==='Perth'){
    perthQueries.push({from:u.searchParams.get('from'),to:u.searchParams.get('to'),refresh:u.searchParams.get('refresh')});
    if(u.searchParams.get('refresh')!=='1')return r.fulfill({status:503,json:{error:'Fixture data unavailable'}});
    return r.fulfill({json:{events:[{id:'after-retry',title:'A verified listing after retry',start:'2027-04-26',end:'2027-04-26',cost:'free'}],sources:['Fixture']}});
   }
   const events=name==='Melbourne'?[{id:'test-listing',title:'A separate scheduled event',start:'2027-04-25',end:'2027-04-25',cost:'free',url:'https://example.com/events'}]:[];
   return r.fulfill({json:{events,sources:['Fixture']}});
  }
  return r.continue();
 });
 await p.goto(base+'/events');
 const find=async name=>{
  await p.getByLabel('Find event city').fill(name);
  await p.getByRole('button',{name:'Find city',exact:true}).click();
  await p.getByRole('button',{name:'Set travel city',exact:true}).click();
  await p.getByRole('heading',{name:new RegExp('^'+name+', Australia ·')}).waitFor();
 };
 const agenda=p.getByRole('region',{name:'Holiday information'});
 const date=d=>p.getByRole('button',{name:new RegExp('^2027-04-'+d+' · ')});
 await find('Melbourne');
 const main=p.getByRole('region',{name:'Travel city monthly events calendar'});
 await date('25').click();
 await agenda.getByRole('heading',{name:'Anzac Day',exact:true}).waitFor();
 await agenda.getByText('Check local opening hours before visiting.').waitFor();
 await main.getByText(/Unmarked dates may still be holidays/).waitFor();
 assert.match(await agenda.getByRole('link',{name:'Official source for Anzac Day'}).getAttribute('href'),/^https:\/\/www\.fairwork\.gov\.au\//);
 await main.getByRole('heading',{name:'A separate scheduled event'}).waitFor();
 assert.match(await date('25').getAttribute('aria-label'),/1 listed events · Public holiday: Anzac Day/);
 assert.doesNotMatch(await date('26').getAttribute('aria-label'),/holiday/i);
 assert.equal(await p.getByText('Next listed dates',{exact:true}).count(),0);
 const daily=main.locator('.ww-month-agenda'),filter=daily.getByRole('combobox',{name:'Filter events'});
 assert.equal(await daily.getByRole('combobox').count(),1);
 await daily.getByText('1 event',{exact:true}).waitFor();
 await filter.selectOption('paid');
 await daily.getByText('No listings match these filters.').waitFor();
 assert.equal(await daily.getByText('Other sources may have more events.').count(),0);
 await daily.getByText('Showing 0 of 1 event',{exact:true}).waitFor();
 await find('Brisbane');
 assert.match(await date('25').getAttribute('aria-label'),/Commemoration: Anzac Day/);
 await date('26').click();
 await agenda.getByText(/Observed holiday · Queensland/).waitFor();
 await main.getByText('No verified listings for this date.').waitFor();
 await daily.getByText('Local event coverage is limited. Explore the official local event calendar for more activities.').waitFor();
 assert.match(await daily.getByRole('link',{name:'Brisbane City Council events'}).getAttribute('href'),/^https:\/\/www\.brisbane\.qld\.gov\.au\//);
 await main.locator('.ww-month-note').getByText(/Checked sources: Fixture/).waitFor();
 assert.equal(await daily.getByRole('combobox').count(),0);
 assert.equal(await daily.getByRole('button',{name:'Retry',exact:true}).count(),0);
 await find('Perth');
 await date('26').click();
 await agenda.getByText(/Observed holiday · Western Australia/).waitFor();
 await main.getByText('Perth event listings are unavailable.').waitFor();
 await daily.getByText(/We couldn’t check the event sources/).waitFor();
 assert.equal(await daily.getByText('Other sources may have more events.').count(),0);
 assert.equal(await agenda.getByText(/Queensland/).count(),0);
 await daily.getByRole('button',{name:'Retry',exact:true}).click();
 await daily.getByRole('heading',{name:'A verified listing after retry'}).waitFor();
 assert.equal(await date('26').getAttribute('aria-pressed'),'true');
 assert.deepEqual(perthQueries.slice(-2),[
  {from:'2027-04-01',to:'2027-04-30',refresh:null},
  {from:'2027-04-01',to:'2027-04-30',refresh:'1'}
 ]);
 assert.ok(await main.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 assert.ok(await date('26').locator('.ww-holiday-dot').isVisible());
 if(width<=850){
  const cal=await main.locator('.ww-month-left').boundingBox(),day=await daily.boundingBox();
  assert.ok(day.y>=cal.y+cal.height-1);
 }
 if(process.env.HOLIDAY_SHOTS)await main.screenshot({path:process.env.HOLIDAY_SHOTS+'/events-holidays-'+width+'.png'});
 await p.getByLabel('Event month',{exact:true}).fill('2028-04');
 await main.getByRole('heading',{name:'Perth, Australia · April 2028'}).waitFor();
 await main.getByText('Rule-based holiday estimates. Check official local dates before travel.',{exact:true}).waitFor();
 const estimate=main.getByRole('button',{name:/^2028-04-25 · .*Rule-based estimate: Anzac Day/i});
 await estimate.click();
 await main.getByRole('link',{name:/Rule source for Anzac Day/i}).waitFor();
 assert.equal(await main.getByRole('link',{name:/Official source for Anzac Day/i}).count(),0);
});

test('Jakarta distinguishes collective leave and Christmas while the event feed is down',async t=>{
 const browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:390,height:840},timezoneId:'Asia/Jakarta'});
 await p.clock.setFixedTime(new Date('2026-12-15T04:00:00Z'));
 await p.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(_ok,err){err({code:1});}}}));
 await p.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='geocoding-api.open-meteo.com')return r.fulfill({json:{results:[{name:'Jakarta',admin1:'Jakarta Special Capital Region',country:'Indonesia',country_code:'ID',latitude:-6.21,longitude:106.85,timezone:'Asia/Jakarta'}]}});
  if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname==='/api/city-guide')return r.fulfill({json:{cities:[],places:[]}});
  if(u.pathname==='/api/events')return r.fulfill({status:503,json:{error:'Fixture event data unavailable'}});
  return r.continue();
 });
 await p.goto(base+'/events');
 await p.getByRole('combobox',{name:'Find event city'}).fill('Jak');
 await p.getByRole('listbox',{name:'Suggested cities'}).getByRole('option',{name:/^Jakarta.*Indonesia/}).first().click();
 await p.getByRole('heading',{name:/^Jakarta.*Indonesia · December 2026/}).waitFor();
 const holiday=p.getByRole('region',{name:'Holiday information'});
 const leave=p.getByRole('button',{name:/^2026-12-24.*Collective leave: Christmas/});
 const christmas=p.getByRole('button',{name:/^2026-12-25.*Public holiday: Christmas Day/});
 await leave.click();
 await holiday.getByText('Collective leave · Indonesia',{exact:true}).waitFor();
 await holiday.getByText(/not a public holiday/).waitFor();
 await christmas.click();
 await holiday.getByText('Public holiday · Indonesia',{exact:true}).waitFor();
 await holiday.getByRole('heading',{name:'Christmas Day',exact:true}).waitFor();
 assert.match(await holiday.getByRole('link',{name:'Official source for Christmas Day'}).getAttribute('href'),/^https:\/\/www\.setneg\.go\.id\//);
});
