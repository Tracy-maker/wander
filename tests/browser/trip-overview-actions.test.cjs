const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');
const key='wanderwhiz.trip.v1';
const seed=async(page,withFavorites=false)=>page.addInitScript(({key,withFavorites})=>{
 if(localStorage.getItem(key))return;
 localStorage.setItem(key,JSON.stringify({currency:'AUD',currencyManual:true,budgets:{AUD:20000},saved:withFavorites?[
  {id:'museum',kind:'attraction',name:'Ottawa gallery',latitude:45.423,longitude:-75.693},
  {id:'food',kind:'food',name:'Ottawa café',city:{name:'Ottawa',country:'CA'}},
  {id:'local',kind:'food',name:'Melbourne lunch',address:'Flinders Street, Melbourne, Australia'},
  {id:'legacy',kind:'event',name:'Old favorite, no city'},
 ]:[]}));
},{key,withFavorites});

test('My Trip groups favorites by city and has separate plan and spending entry points',async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
 const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 p.setDefaultTimeout(8000);await seed(p,true);
 let agentRequests=0;
 await p.route('**/api/travel-agent',r=>{agentRequests++;return r.fulfill({status:503,json:{answer:'Not used by these controls.'}});});
 await p.goto(base+'/trip');
 const favorites=p.getByRole('region',{name:'Saved places'}),ottawa=favorites.getByRole('region',{name:'Canada',exact:true}).getByRole('region',{name:'Ottawa',exact:true});
 await ottawa.getByRole('heading',{name:'Ottawa gallery'}).waitFor();
 await ottawa.getByRole('heading',{name:'Ottawa café'}).waitFor();
 await favorites.getByRole('region',{name:'Other cities'}).getByRole('heading',{name:'Old favorite, no city'}).waitFor();
 await favorites.getByRole('combobox',{name:'Favorite city'}).selectOption({label:'Ottawa'});
 await favorites.getByRole('combobox',{name:'Favorite type'}).selectOption('food');
 assert.deepEqual(await favorites.locator('article h5').allTextContents(),['Ottawa café']);
 await favorites.getByRole('combobox',{name:'Favorite type'}).selectOption('all');
 await favorites.getByRole('combobox',{name:'Favorite city'}).selectOption('all');
 await favorites.getByRole('heading',{name:'Old favorite, no city'}).waitFor();
 const starters=p.getByRole('region',{name:'Ways to plan your trip'});
 await starters.getByRole('link',{name:'Create a trip',exact:true}).click();
 await p.getByRole('form',{name:'Create a starter itinerary'}).waitFor();
 await starters.getByRole('button',{name:'Ask Pip to plan',exact:true}).click();
 const pip=p.getByRole('complementary',{name:'Pip travel assistant'});
 await pip.getByRole('textbox',{name:'Ask Pip',exact:true}).waitFor();
 await pip.getByRole('button',{name:'Minimise Pip'}).click();
 await p.getByRole('link',{name:'Log spending',exact:true}).click();
 await p.waitForURL('**/trip#trip-log');
 await p.getByRole('form',{name:'Log an expense'}).waitFor();
 assert.equal(agentRequests,0);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
});

test('a dated spending link preselects calendar and log form without creating a plan or purchase',async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
 const p=await b.newPage({viewport:{width:1280,height:900}});
 p.setDefaultTimeout(8000);await seed(p);
 const day='2030-02-14';
 await p.goto(base+'/trip?spendingDate='+day+'#trip-spending');
 const budget=p.getByRole('region',{name:'Spending tracker'}),calendar=p.getByRole('region',{name:'Monthly spending calendar'});
 const selected=calendar.getByRole('button',{name:'Spending on '+day,exact:true});
 await selected.waitFor();assert.equal(await selected.getAttribute('aria-pressed'),'true');
 const form=p.getByRole('form',{name:'Log an expense'});
 assert.equal(await form.getByLabel('Expense date',{exact:true}).inputValue(),day);
 assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).expenses?.length??0,key),0);
 assert.equal(await p.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1')),null);
 await form.getByLabel('Purchase name',{exact:true}).fill('Trail shoes');
 await form.getByLabel('Expense category',{exact:true}).selectOption('Other');
 await form.getByLabel('Expense amount',{exact:true}).fill('60');
 await form.getByRole('button',{name:'Add expense',exact:true}).click();
 await budget.getByText('Spending limit remaining',{exact:false}).waitFor();
 assert.match(await budget.locator('.ww-budget-total').innerText(),/140\.00/);
 const edit=calendar.getByRole('button',{name:'Edit expense Trail shoes',exact:true});
 await edit.waitFor();
 const old=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).expenses[0],key);
 await edit.click();
 const editor=calendar.getByRole('form',{name:'Edit expense'});
 await editor.getByLabel('Expense name',{exact:true}).fill('Waterproof trail shoes');
 await editor.getByRole('button',{name:'Save changes'}).click();
 await calendar.getByRole('button',{name:'Edit expense Waterproof trail shoes',exact:true}).waitFor();
 const saved=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).expenses[0],key);
 assert.deepEqual(saved,{...old,name:'Waterproof trail shoes'});
 assert.equal(saved.day,day);assert.equal(saved.currency,'AUD');assert.equal(saved.amount,6000);
 assert.equal(await p.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1')),null);
 await p.goto(base+'/trip?spendingDate=2030-02-31#trip-spending');
 assert.notEqual(await form.getByLabel('Expense date',{exact:true}).inputValue(),'2030-02-31');
});
