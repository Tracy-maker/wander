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
    return route.fulfill({json:{timezone:melbourne.zone,current:{time:today+'T09:00',temperature_2m:19,apparent_temperature:18,relative_humidity_2m:60,weather_code:61,wind_speed_10m:20,is_day:1},daily:{time:dates,temperature_2m_max:dates.map(()=>22),temperature_2m_min:dates.map(()=>14),precipitation_probability_max:dates.map(()=>80),weather_code:dates.map(()=>61)}}});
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

test('desktop and narrow phone Notes keep only title and text until Edit, without a currency prompt',async t=>open(t,async(page,width)=>{
 await page.goto(base+'/trip?spendingDate='+today+'#trip-spending');
 const calendar=page.getByRole('region',{name:'Monthly spending calendar',exact:true});
 const note=calendar.getByRole('region',{name:'Travel note for the selected day',exact:true});
 const dialog=page.getByRole('dialog',{name:'Travel-day currency reminder',exact:true});
 const body=note.locator('article');
 const pencil=note.getByRole('button',{name:'Edit note',exact:true});
 await body.getByText('We stayed longer by the river.').waitFor();
 assert.equal(await dialog.isVisible(),false);
 assert.equal(await body.getByRole('heading').innerText(),title);
 assert.equal(await body.locator('time').count(),0);
 assert.equal(await note.getByRole('form').count(),0);
 const picker=note.getByRole('combobox',{name:'Note for',exact:true});
 assert.equal(await picker.inputValue(),'osaka');
 assert.equal(await picker.evaluate(el=>el.getBoundingClientRect().right<=el.closest('section').getBoundingClientRect().right),true);
 const target=await pencil.boundingBox();
 assert.ok(target.width>=44&&target.height>=44,`Edit tap target at ${width}`);
 await pencil.focus();
 await page.keyboard.press('Enter');
 const editor=note.getByRole('form',{name:'Daily note',exact:true});
 const input=editor.getByRole('textbox',{name:'Note title (optional)',exact:true});
 assert.equal(await input.evaluate(e=>e===document.activeElement),true);
 await input.fill('An unsaved change');
 const cancel=editor.getByRole('button',{name:'Cancel',exact:true});
 assert.ok((await cancel.boundingBox()).height>=44);
 await cancel.click();
 assert.equal(await pencil.evaluate(e=>e===document.activeElement),true);
 assert.equal(await body.getByRole('heading').innerText(),title);
 await calendar.getByRole('button',{name:'Spending on '+yesterday,exact:true}).click();
 await body.getByRole('heading',{name:'Market morning',exact:true}).waitFor();
 assert.equal(await dialog.isVisible(),false);
 await page.getByRole('link',{name:'Log an expense',exact:true}).click();
 await dialog.waitFor();
 assert.equal(await page.locator('#trip-spending input[aria-label="Log date"]').inputValue(),yesterday);
 assert.match(await dialog.innerText(),/Osaka \(JPY\).*Sydney \(AUD\)/s);
 await dialog.getByRole('button',{name:'Choose later',exact:true}).click();
 const expense=page.getByRole('form',{name:'Log an expense',exact:true});
 assert.equal(await expense.getByRole('button',{name:'Add expense',exact:true}).isDisabled(),true);
 const help=expense.getByRole('button',{name:'See the currencies for this day'});
 await help.click();
 await dialog.getByRole('button',{name:'JPY · Osaka',exact:true}).click();
 assert.equal(await expense.getByLabel('Expense currency').inputValue(),'JPY');
}));

test('home tools, weather and Events all fit at four widths while keeping the existing controls',async t=>open(t,async(page,width)=>{
 await page.goto(base);
 const hero=page.locator('.ww-home-hero');
 assert.deepEqual((await hero.getByRole('link').allTextContents()).map(x=>x.trim()),['Start Exploring →','Quick Start']);
 assert.match(await hero.innerText(),/A slow morning, a side street/);
 assert.equal(await page.getByRole('link',{name:'Open My Trip'}).isVisible(),true);
 const tiles=page.locator('.ww-feature-strip .ww-feature');
 assert.equal(await tiles.count(),5);
 assert.equal(await tiles.evaluateAll(links=>new Set(links.map(link=>getComputedStyle(link.querySelector('.ww-feature-icon')).backgroundColor)).size),5);
 assert.equal(await tiles.evaluateAll(links=>links.every(link=>{const r=link.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth;})),true);
 await page.goto(base+'/weather');
 const forecast=page.locator('.ww-forecast-grid');
 const cards=forecast.locator('article');
 await forecast.getByText('Today',{exact:true}).waitFor();
 assert.equal(await cards.count(),7);
 assert.equal(await forecast.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
 assert.equal(await cards.evaluateAll(els=>new Set(els.map(el=>el.getBoundingClientRect().y)).size===1),width>=1280);
 await page.goto(base+'/events');
 const calendar=page.getByRole('region',{name:'Travel city monthly events calendar'});
 const eventGrid=calendar.locator('.ww-month-picker');
 await calendar.getByRole('heading',{name:'Melbourne events · December 2026'}).waitFor();
 assert.equal(await eventGrid.getByRole('heading').count(),0);
 assert.ok((await calendar.getByLabel('Event month',{exact:true}).boundingBox()).width>=125);
 await calendar.getByRole('button',{name:'Next daily events'}).waitFor();
 assert.equal(await calendar.locator('.ww-month-agenda-list > li').count(),3);
 await calendar.getByRole('button',{name:'Next daily events'}).click();
 assert.equal(await calendar.locator('.ww-month-agenda-list > li').count(),1);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
}));

test('World clock cards and the narrow currency picker remain readable and keyboard-operable',async t=>open(t,async(page,width)=>{
 await page.goto(base+'/time');
 const board=page.getByRole('region',{name:'My city clocks',exact:true});
 const london=board.getByRole('button',{name:'London',exact:true});
 const remove=board.getByRole('button',{name:'Remove London',exact:true});
 const search=board.getByRole('textbox',{name:'Find a clock city',exact:true});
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
 assert.equal(await words.innerText(),width<=560?'Choose':'Choose currency');
 assert.equal(await words.evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
 await page.keyboard.press('Enter');
 await page.getByRole('searchbox',{name:'Search from currencies',exact:true}).waitFor();
 await page.keyboard.press('Escape');
 assert.equal(await picker.evaluate(e=>e===document.activeElement),true);
}));
