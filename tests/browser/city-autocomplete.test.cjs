const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');

for(const width of [390,1280])test('City autocomplete starts after 3 characters on the travel tools at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:850},timezoneId:'Australia/Melbourne',reducedMotion:'reduce',isMobile:width<500,hasTouch:width<500});
 await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(_ok,err){err({code:1});}}}));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==new URL(base).origin)return route.abort();
  if(/^\/api\/(events|city-guide|discover)/.test(url.pathname))return route.fulfill({json:{events:[],cities:[],places:[],sources:['Ticket Fairy']}});
  return route.continue();
 });
 for(const [path,label] of [['/attractions','City or coordinates'],['/maps','City or coordinates'],['/events','Find event city'],['/weather','City or coordinates'],['/time','Find a clock city'],['/trip','Destination']]){
  await page.goto(base+path);
  if(path==='/trip'){
   const start=page.getByRole('link',{name:'Make a trip',exact:true});
   await start.evaluate(el=>el.scrollIntoView({block:'center'}));
   await start.click();
  }
  const input=page.getByRole('combobox',{name:label,exact:true});
  await input.fill('M');
  const list=page.getByRole('listbox',{name:'Suggested cities'});
  assert.equal(await list.count(),0);
  await input.fill('Me');
  assert.equal(await list.count(),0);
  await input.fill('Mel');
  if(path==='/weather'){const hint=page.getByText('Type at least 3 characters for city suggestions.',{exact:true}).first();await hint.waitFor({state:'attached'});assert.ok((await input.getAttribute('aria-describedby')).includes(await hint.getAttribute('id')));}else await page.getByText('Type at least 3 characters for city suggestions.',{exact:true}).first().waitFor();
  const melbourne=list.getByRole('option',{name:'Melbourne, Australia',exact:true});
  await melbourne.waitFor({timeout:7000});
  assert.equal(await input.inputValue(),'Mel','typing alone must not select anything');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path+' stays within viewport');
  await input.press('Escape');
  assert.equal(await list.count(),0);
  await input.press('ArrowDown');
  await list.getByRole('option',{selected:true}).waitFor({timeout:2500});
  if(path==='/events'){
   assert.ok((await input.boundingBox()).width>(width<500?245:400));
   if(width<500)await melbourne.tap();else await melbourne.click();
   await page.getByRole('heading',{name:/^Melbourne, Australia ·/}).waitFor();
  }
  if(path==='/time'){
   await melbourne.click();
   await page.getByRole('button',{name:'Set as home',exact:true}).waitFor();
   await page.getByRole('button',{name:'Add favorite',exact:true}).waitFor();
  }
  if(path==='/trip'){
   await melbourne.click();
   assert.equal(await input.inputValue(),'Melbourne, Australia');
   const departure=page.getByRole('combobox',{name:'Departure city'});
   await departure.fill('Dal');
   await list.getByRole('option',{name:'Dalian, China',exact:true}).click();
   assert.equal(await departure.inputValue(),'Dalian, China');
  }
 }
 await page.goto(base+'/trip');
 await page.getByRole('button',{name:'Ask Pip to plan',exact:true}).click();
 const questions=page.getByRole('region',{name:'Plan a trip with Pip',exact:true});
 const origin=questions.getByRole('combobox',{name:'Departure city',exact:true});
 await origin.fill('Mel');
 const options=page.getByRole('listbox',{name:'Suggested cities'});
 await options.getByRole('option',{name:'Melbourne, Australia',exact:true}).click();
 assert.equal(await origin.inputValue(),'Melbourne, Australia');
 await questions.getByRole('button',{name:'Next',exact:true}).click();
 const destination=questions.getByRole('combobox',{name:'Destination',exact:true});
 await destination.fill('Dal');
 await options.getByRole('option',{name:'Dalian, China',exact:true}).click();
 await questions.getByRole('button',{name:'Next',exact:true}).click();
 await questions.getByRole('heading',{name:'When do you want to start?',exact:true}).waitFor({timeout:5000});
});
