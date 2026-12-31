const {openPlanPage,openMenu}=require('./my-plan-navigation.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname),'Use a local test build.');

async function alignedPair(left,right){
 const [a,b]=await Promise.all([left.boundingBox(),right.boundingBox()]);
 assert.ok(a&&b&&a.x+a.width+6<=b.x,'targets should be visibly separate');
 assert.ok(a.height>=44&&Math.abs(a.height-b.height)<1&&Math.abs(a.width-b.width)<1);
 assert.ok(Math.abs(a.y-b.y)<1,'controls should line up');
}

for(const width of [320,390,768,1280])test('saved trip controls and their labels stay aligned at '+width,async t=>{
 const browser=await chromium.launch();
 t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width,height:820},isMobile:width<600,hasTouch:width<600,reducedMotion:'reduce'});
 p.setDefaultTimeout(6000);
 await p.route('**/*',r=>new URL(r.request().url()).origin===base.origin?r.continue():r.abort());
 await p.addInitScript(()=>localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{
  id:'test-osaka',name:'Osaka trip',destination:'Osaka, Japan',currency:'JPY',budget:50000,startDate:'2031-02-14',
  days:Array.from({length:11},()=>({items:[]}))
 }])));
 await p.goto(base.origin+'/trip/pip/test-osaka');
 const action=(role,name)=>p.getByRole(role,{name,exact:true});
 await openPlanPage(p,'Settings');
 const download=action('button','Download trip plan'),budget=action('link','View trip budget');
 await download.waitFor();
 await p.evaluate(()=>document.fonts.ready);
 if(width===320){
  const [a,b]=await Promise.all([download.boundingBox(),budget.boundingBox()]);
  assert.ok(a&&b&&a.height>=44&&b.height>=44&&b.y>=a.y+a.height, 'secondary actions stack without losing tap area on narrow phones');
 }else await alignedPair(download,budget);
 for(const child of width===320?[]:['strong','small']){
  const [a,b]=await Promise.all([download.locator(child).boundingBox(),budget.locator(child).boundingBox()]);
  assert.ok(a&&b&&Math.abs(a.y-b.y)<1,'wrapping the budget must not move either label');
 }
 const amount=budget.getByText('Open My Spending',{exact:true});
 assert.ok(await amount.evaluate(el=>el.offsetHeight<=parseFloat(getComputedStyle(el).lineHeight)+1));
 await openPlanPage(p,'Day');
 const weather=action('button','Weather for this day'),agenda=action('link','Agenda for this day');
 assert.ok(!await weather.isVisible()&&!await agenda.isVisible());assert.equal(await agenda.count(),0);await p.getByRole('button',{name:'Calendar',exact:true}).click();
 const day=action('button','Calendar');
 await require('./my-plan-navigation.cjs').chooseDay(p,{index:10});
 assert.match(await p.locator('.ww-trip-date-tab[aria-current=date]').innerText(),/Day 11/);
 await p.getByRole('button',{name:'Calendar',exact:true}).click();await weather.click();
 const forecast=action('dialog','Weather for this day');
 await forecast.getByText(/2031-02-24/).waitFor();
 await forecast.getByRole('button',{name:'Close weather forecast'}).click();
 assert.ok(await day.evaluate(el=>{
  const s=getComputedStyle(el),c=document.createElement('canvas').getContext('2d');
  c.font=s.fontSize+' '+s.fontFamily;
  return (el.getBoundingClientRect().width>=44&&el.getBoundingClientRect().height>=44);
 }),'leave room for the full date and the dropdown arrow');
 await openPlanPage(p,'Settings');
 await alignedPair(action('link','Make a trip'),action('button','Plan with Pip'));
 await action('button','Plan with Pip').click();
 const dialog=action('dialog','Plan a new trip');
 const departure=dialog.getByLabel('Departure city',{exact:true});
 assert.ok(await departure.evaluate(el=>el.offsetHeight>=44&&parseFloat(getComputedStyle(el).borderWidth)>0));
 await departure.fill('Melbourne');
 const next=dialog.getByRole('button',{name:'Next',exact:true});
 const box=await next.boundingBox();
 assert.ok(box&&box.height>=44&&box.width>=44);
 await next.click();
 await dialog.getByLabel('Destination',{exact:true}).waitFor();
 assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth&&document.documentElement.scrollWidth<=innerWidth));
});

for(const width of [320,390])test('an opened stop menu leaves text, map and actions tappable at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:820},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
 await page.route('**/*',r=>new URL(r.request().url()).origin===base.origin?r.continue():r.abort());
 await page.addInitScript(()=>{
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'menu-layout',name:'Melbourne',destination:'Melbourne, Australia',currency:'AUD',budget:100,source:'manual',startDate:'2031-02-14',days:[{id:'d1',day:1,items:[
   {id:'library',time:'09:00–10:00',title:'State Library Victoria with a long title',category:'Indoor'}
  ]}]}]));
 });
 await page.goto(base.origin+'/trip/pip/menu-layout');
 const heading=page.getByRole('heading',{name:'State Library Victoria with a long title',exact:true});
 await require('./my-plan-navigation.cjs').enterEditMode(page);
 const menu=page.locator('summary[aria-label="Options for State Library Victoria with a long title"]');
 await menu.scrollIntoViewIfNeeded();
 const [label,toggle]=await Promise.all([heading.boundingBox(),menu.boundingBox()]);
 assert.ok(toggle.x>=label.x+label.width-1&&toggle.width>=44&&toggle.height>=44);
 await menu.tap();
 const edit=page.getByRole('button',{name:'Edit stop',exact:true});
 await edit.scrollIntoViewIfNeeded();
 const [openToggle,b]=await Promise.all([menu.boundingBox(),edit.boundingBox()]);
 assert.ok(b.height>=44&&b.y>=openToggle.y+openToggle.height);
 await edit.tap();
 await page.getByRole('button',{name:/Save (stop|changes)/}).waitFor();
});
