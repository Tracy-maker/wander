const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');

for(const width of [320,390,1280])test('local holiday markers and holiday details coexist with events and survive network failure at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width,height:840},timezoneId:'Australia/Melbourne'});
 await p.clock.setFixedTime(new Date('2027-04-25T02:00:00Z'));
 await p.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(_ok,err){err({code:1});}}}));
 await p.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname==='/api/city-guide')return r.fulfill({json:{cities:[],places:[]}});
  if(u.pathname==='/api/events'){
   const name=u.searchParams.get('city');
   if(name==='Perth')return r.fulfill({status:503,json:{error:'Fixture data unavailable'}});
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
  await p.getByRole('heading',{name:new RegExp('^'+name+' ·')}).waitFor();
 };
 const agenda=p.getByRole('region',{name:'Holiday information'});
 const date=d=>p.getByRole('button',{name:new RegExp('^2027-04-'+d+' · ')});
 await find('Melbourne');
 const main=p.getByRole('region',{name:'Travel city monthly events calendar'});
 await date('25').click();
 await agenda.getByRole('heading',{name:'Anzac Day',exact:true}).waitFor();
 assert.match(await agenda.getByRole('link',{name:'Official source for Anzac Day'}).getAttribute('href'),/^https:\/\/www\.fairwork\.gov\.au\//);
 await main.getByRole('heading',{name:'A separate scheduled event'}).waitFor();
 assert.match(await date('25').getAttribute('aria-label'),/1 listed events · Public holiday: Anzac Day/);
 assert.doesNotMatch(await date('26').getAttribute('aria-label'),/holiday/i);
 assert.equal(await p.getByText('Next listed dates',{exact:true}).count(),0);
 assert.equal(await main.locator('.ww-month-agenda').getByRole('combobox').count(),1);
 await find('Brisbane');
 assert.match(await date('25').getAttribute('aria-label'),/Commemoration: Anzac Day/);
 await date('26').click();
 await agenda.getByText(/Observed holiday · Queensland/).waitFor();
 await main.getByText('No verified listings for this date.').waitFor();
 assert.equal(await main.locator('.ww-month-agenda').getByRole('combobox').count(),0);
 await find('Perth');
 await date('26').click();
 await agenda.getByText(/Observed holiday · Western Australia/).waitFor();
 await main.getByText('Perth event listings are unavailable.').waitFor();
 assert.equal(await agenda.getByText(/Queensland/).count(),0);
 assert.ok(await main.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 assert.ok(await date('26').locator('.ww-holiday-dot').isVisible());
 if(process.env.HOLIDAY_SHOTS)await main.screenshot({path:process.env.HOLIDAY_SHOTS+'/events-holidays-'+width+'.png'});
});
