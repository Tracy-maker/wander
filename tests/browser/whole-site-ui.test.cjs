const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
const origin=new URL(base).origin;
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required');
const today='2026-12-13',yesterday='2026-12-12';
const melbourne={name:'Melbourne',country:'AU',lat:-37.81,lng:144.96,zone:'Australia/Melbourne'};
const title='A quiet afternoon by the riverside';

async function open(t,run){
 const browser=await chromium.launch();
 t.after(()=>browser.close());
 for(const width of [320,390,1280,1440]){
  const page=await browser.newPage({viewport:{width,height:850},hasTouch:width<500,isMobile:width<500,timezoneId:melbourne.zone,reducedMotion:'reduce'});
  await page.clock.setFixedTime(new Date('2026-12-13T04:00:00Z'));
  await page.addInitScript(({today,yesterday,title,melbourne})=>{
   Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:ok=>ok({coords:{latitude:melbourne.lat,longitude:melbourne.lng}})}});
   if(sessionStorage.getItem('ui-audit-fixture'))return;
   sessionStorage.setItem('ui-audit-fixture','1');
   localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',currencyManual:true}));
   const common={budget:0,startDate:yesterday,days:[{items:[]},{items:[]}]};
   localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([
    {...common,id:'osaka',name:'Osaka Adventure A Very Long Multi-City Trip Name',destination:'Osaka',currency:'JPY'},
    {...common,id:'sydney',name:'Sydney weekend',destination:'Sydney',currency:'AUD'}
   ]));
   localStorage.setItem('wander.trip.lifecycle.v1.osaka',JSON.stringify({stage:'planning',notes:[
    {date:today,title,text:'We stayed longer by the river.'},
    {date:yesterday,title:'Market morning',text:'Yesterday was just as good.'}
   ]}));
   localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({manual:true,primary:melbourne}));
  },{title,today,yesterday,melbourne});
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.hostname==='api.open-meteo.com'){
    const dates=Array.from({length:7},(_,index)=>`2026-12-${13+index}`);
    return route.fulfill({json:{timezone:melbourne.zone,current:{time:today+'T15:00',temperature_2m:19,apparent_temperature:18,relative_humidity_2m:60,weather_code:61,wind_speed_10m:20,is_day:1},daily:{time:dates,temperature_2m_max:dates.map(()=>22),temperature_2m_min:dates.map(()=>14),precipitation_probability_max:dates.map(()=>80),weather_code:dates.map(()=>61)}}});
   }
   if(url.pathname==='/api/events')return route.fulfill({json:{events:[1,2,3,4].map(id=>({id:String(id),title:'Test event '+id,start:today,end:today,cost:'free',venue:'Town Hall',source:'Fixtures'}))}});
   if(url.pathname==='/api/city-guide')return route.fulfill({json:url.searchParams.get('mode')==='nearby'?{cities:[]}:{city:melbourne,places:[]}});
   if(url.origin!==origin)return route.abort();
   if(url.pathname.startsWith('/api/'))return route.fulfill({status:503,json:{message:'Fixture only'}});
   return route.continue();
  });
  page.setDefaultTimeout(8000);
  try{await run(page,width);}finally{await page.close();}
 }
}

test('spending calendar keeps archived notes hidden and does not prompt for currency until logging an expense',async t=>open(t,async(page,width)=>{
 await page.goto(base+'/trip?spendingDate='+today+'#trip-spending');
 const calendar=page.getByRole('region',{name:'Monthly spending calendar',exact:true});
 const dialog=page.getByRole('dialog',{name:'Travel-day currency reminder',exact:true});
 await calendar.waitFor();
 assert.equal(await calendar.getByRole('region',{name:'Travel note for the selected day',exact:true}).count(),0);
 assert.equal(await page.getByRole('button',{name:'Day notes',exact:true}).count(),0);
 assert.equal(await dialog.isVisible(),false);
 const day=calendar.getByRole('button',{name:'Spending on '+yesterday,exact:true});
 await day.click();
 assert.equal(await day.getAttribute('aria-description'),null);
 assert.doesNotMatch(await calendar.innerText(),/Market morning|We stayed longer by the river/);
 assert.equal(await dialog.isVisible(),false);
 assert.ok(await calendar.evaluate(el=>el.getBoundingClientRect().right<=innerWidth+1),width+' fits the calendar');
 await page.getByRole('link',{name:'Log an expense',exact:true}).click();
 await dialog.waitFor();
 assert.equal(await page.locator('#trip-spending input[aria-label="Log date"]').inputValue(),yesterday);
 assert.match(await dialog.innerText(),/Osaka \(JPY\).*Sydney \(AUD\)/s);
 await dialog.getByRole('button',{name:'Choose later',exact:true}).click();
 const expense=page.getByRole('form',{name:'Log an expense',exact:true});
 await expense.getByRole('button',{name:'Add expense',exact:true}).click();
 await expense.getByRole('alert').filter({hasText:'Choose the currency on your receipt.'}).waitFor();
 const help=expense.getByRole('button',{name:'See the currencies for this day'});
 await help.click();
 await dialog.getByRole('button',{name:'JPY · Osaka',exact:true}).click();
 assert.equal(await expense.getByLabel('Expense currency').inputValue(),'JPY');
}));

test('home tools, weather and Events all fit at four widths while keeping the existing controls',async t=>open(t,async(page,width)=>{
 await page.goto(base);
 const hero=page.locator('.ww-home-hero');
 // The route bundle mounts asynchronously; assert the full rendered Home, not its loading shell.
 await hero.waitFor();
 await page.locator('.ww-home-finale').getByRole('link',{name:'User Guide',exact:true}).waitFor();
 assert.equal(await hero.getByRole('link',{name:'Create a trip',exact:true}).getAttribute('href'),'/trip#trip-starter');
 assert.equal(await hero.getByRole('button',{name:'Plan with Pip',exact:true}).count(),1);
 assert.deepEqual((await page.locator('.ww-home-finale').getByRole('link').allTextContents()).map(x=>x.trim()),['Start Exploring →','User Guide']);
 assert.match(await hero.innerText(),/Plan the places you love\. Adapt when life changes\./);
 assert.equal(await page.getByRole('link',{name:'Open My Trip'}).isVisible(),true);
 assert.equal(await page.locator('.ww-feature-strip').count(),0);
 const menu=page.getByRole('button',{name:'Open navigation',exact:true});
 if(await menu.isVisible())await menu.click();
 const nav=page.getByRole('navigation',{name:'Main navigation'});
 assert.deepEqual(await nav.getByRole('link').evaluateAll(links=>links.map(link=>link.getAttribute('href'))),['/','/attractions','/events','/travel-essentials','/trip']);
 for(const link of await nav.getByRole('link').all())assert.equal(await link.isVisible(),true);
 const closeMenu=page.getByRole('button',{name:'Close navigation',exact:true});
 if(await closeMenu.isVisible())await closeMenu.click();
 assert.equal(await page.locator('.ww-home-scene').count(),4);
 assert.ok(await page.locator('.ww-home-scene').evaluateAll(els=>els.every(el=>el.getBoundingClientRect().right<=innerWidth+1)));
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 await page.goto(base+'/weather');
 const forecast=page.locator('.ww-forecast-grid');
 const cards=forecast.locator('article');
 await forecast.getByText('Today',{exact:true}).waitFor();
 assert.equal(await cards.count(),7);
 assert.equal(await forecast.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
 assert.equal(await cards.evaluateAll(els=>new Set(els.map(el=>el.getBoundingClientRect().y)).size===1),true);
 await page.goto(base+'/events');
 const calendar=page.getByRole('region',{name:'Travel city monthly events calendar'});
 const eventGrid=calendar.locator('.ww-month-picker');
 await calendar.getByRole('heading',{name:'Melbourne, Australia · December 2026'}).waitFor();
 assert.equal(await eventGrid.getByRole('heading').count(),0);
 assert.ok((await calendar.getByLabel('Event month',{exact:true}).boundingBox()).width>=125);
 const events=calendar.getByRole('region',{name:'Calendar day listings'});
 await events.locator('li').first().waitFor();
 assert.equal(await calendar.getByRole('button',{name:'Next daily events'}).count(),0);
 assert.equal(await events.locator('.ww-month-agenda-list > li').count(),4);
 await events.locator('.ww-month-agenda-list > li').last().scrollIntoViewIfNeeded();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
}));

test('World clock cards and the narrow currency picker remain readable and keyboard-operable',async t=>open(t,async(page,width)=>{
 await page.goto(base+'/time');
 const board=page.getByRole('region',{name:'My city clocks',exact:true});
 const london=board.getByRole('button',{name:'London',exact:true});
 const remove=board.getByRole('button',{name:'Remove London',exact:true});
 const search=board.getByRole('combobox',{name:'Find a clock city',exact:true});
 await london.focus();await page.keyboard.press('Space');
 assert.equal(await london.getAttribute('aria-pressed'),'true');
 await page.getByRole('heading',{name:'London',exact:true}).waitFor();
 assert.ok((await london.boundingBox()).height>=44);
 const removeRect=await remove.boundingBox();
 assert.ok(removeRect.height>=44&&removeRect.width>=44);
 await remove.focus();await page.keyboard.press('Enter');
 assert.equal(await search.evaluate(e=>e===document.activeElement),true);
 await page.goto(base+'/currency');
 const picker=page.getByRole('button',{name:'From Choose currency',exact:true});
 await picker.focus();
 const words=picker.locator('.ww-currency-trigger-empty');
 assert.equal((await words.innerText()).trim(),'Choose currency');
 assert.equal(await words.evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
 await page.keyboard.press('Enter');
 await page.getByRole('searchbox',{name:'Search from currencies',exact:true}).waitFor();
 await page.keyboard.press('Escape');
 assert.equal(await picker.evaluate(e=>e===document.activeElement),true);
}));
