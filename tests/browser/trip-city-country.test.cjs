const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');
const key='wander.pip.itineraries.v1';
async function setup(t,width){
 const b=await chromium.launch();t.after(()=>b.close());
 const p=await b.newPage({viewport:{width,height:860},isMobile:width===390,hasTouch:width===390});
 p.setDefaultTimeout(8000);
 await p.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await p.route('**/api/events?*',r=>r.fulfill({json:{events:[],holidays:[]}}));
 await p.route('**/api/discover?*',r=>r.fulfill({json:{places:[]}}));
 return p;
}
const saved=p=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]'),key);
test('manual planning asks for an unknown city’s country and preserves a separate departure',async t=>{
 const p=await setup(t,1280);await p.goto(base+'/trip#trip-starter');
 const f=p.getByRole('form',{name:'Create a starter itinerary'});
 const input=f.getByLabel('Destination',{exact:true});
 await f.getByText('Optional trip details',{exact:true}).click();
 await f.getByLabel('Departure city',{exact:true}).fill('adelaide');
 await input.fill('Ballina');
 await f.getByLabel('Days',{exact:true}).fill('3');
 await f.getByRole('button',{name:'Review trip',exact:true}).click();
 await p.getByText(/Enter a city and country, for example/).waitFor();
 assert.deepEqual(await saved(p),[]);
 await input.fill('Ballina, Ireland');await f.getByRole('button',{name:'Review trip',exact:true}).click();
 const review=p.getByRole('region',{name:'Review your trip'});
 await review.getByText(/Ballina, Ireland/).waitFor();
 await review.getByRole('button',{name:/^Save/}).click();
 await p.waitForURL('**/trip/pip/*');
 await p.getByRole('link',{name:'Overview',exact:true}).click();
 await p.locator('.ww-trip-detail-head').getByText(/^Ballina, Ireland · 1 traveler · /).waitFor();
 const [row]=await saved(p);assert.equal(row.destination,'Ballina, Ireland');assert.equal(row.departureCity,'Adelaide, Australia');assert.equal(row.days.length,3);
});
test('mobile Pip does not accept a country alone, then reviews and saves Melbourne with its country',async t=>{
 const p=await setup(t,390);await p.goto(base+'/trip#trip-plans');
 await p.getByRole('button',{name:'Ask Pip to plan',exact:true}).click();
 const g=p.getByRole('region',{name:'Plan a trip with Pip'});
 await g.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
 await g.getByRole('button',{name:'Next',exact:true}).click();
 const input=g.getByLabel('Destination',{exact:true});
 await input.fill('Australia');await g.getByRole('button',{name:'Next',exact:true}).click();
 await g.getByText(/Enter a city and country/).waitFor();
 await input.fill('Melbourne');await g.getByRole('button',{name:'Next',exact:true}).click();
 await g.getByRole('button',{name:'Next',exact:true}).click();
 await g.getByRole('button',{name:'4 days',exact:true}).click();
 await g.getByRole('button',{name:'Decide later',exact:true}).click();
 await p.waitForURL('**/trip/draft/*');
 await p.getByRole('heading',{name:'Melbourne, Australia',exact:true}).waitFor();
 await p.getByRole('region',{name:'Trip draft'}).getByText(/4 days/).waitFor();
 assert.deepEqual(await saved(p),[]);
 const modal=p.getByRole('dialog',{name:'Plan the open time'});
 await modal.waitFor();
 await modal.getByRole('button',{name:'Close Pip draft'}).click();
 await modal.waitFor({state:'hidden'});
 await p.getByRole('button',{name:'Save dates for manual planning',exact:true}).click();
 await p.waitForURL('**/trip/pip/*');assert.equal((await saved(p))[0].destination,'Melbourne, Australia');
});
test('Pip chat holds an AI draft until its missing country is supplied',async t=>{
 const p=await setup(t,1280);
 await p.route('**/api/travel-agent',r=>r.fulfill({json:{answer:'Review your plan.',itinerary:{destination:'Ballina',currency:'EUR',budget:100,days:[{items:[{title:'River walk',time:'10:00',category:'Explore',estimate:null}]}]}}}));
 await p.goto(base+'/trip');await p.getByRole('button',{name:'Ask Pip',exact:true}).click();
 const g=p.getByRole('complementary',{name:'Pip travel assistant'});
 await g.getByLabel('Ask Pip',{exact:true}).fill('Please create a 1-day trip to Ballina. I prefer river walks and have 100 EUR.');
 await g.getByRole('button',{name:'Send',exact:true}).click();
 await p.waitForURL('**/trip/draft/*');
 const country=p.getByLabel('Destination country',{exact:false});await country.waitFor();
 await p.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
 assert.equal(await p.getByRole('button',{name:'Save to My Trip',exact:true}).isEnabled(),false);
 await country.fill('Ireland');
 await p.getByRole('heading',{name:'Ballina, Ireland',exact:true}).waitFor();
 const save=p.getByRole('button',{name:'Save to My Trip',exact:true});
 // Capture the real pointer sequence and persisted state on the actual Save
 // button. Reusing a viewport box after scrolling can click empty space;
 // a normal locator click still exercises mouse-down -> input blur -> click.
 const evidence=await save.evaluate(el=>{
  const control=document.querySelector('input[placeholder="e.g. Australia"]');
  const priorFocus=document.activeElement===control;
  const trace={priorFocus,pressed:0,blurred:0,clicked:0,savedBeforeClick:-1,country:'',destinations:[]};
  control?.addEventListener('blur',()=>trace.blurred++,{once:true});
  el.addEventListener('pointerdown',()=>trace.pressed++,{once:true});
  el.addEventListener('click',()=>{
   trace.clicked++;
   trace.country=control?.value||'';
   trace.savedBeforeClick=JSON.parse(localStorage.getItem('wander.pip.itineraries.v1')||'[]').length;
   trace.destinations=Array.from({length:localStorage.length},(_,i)=>localStorage.key(i))
    .filter(k=>k?.startsWith('wander.pip.review-draft.v1.')).map(k=>JSON.parse(localStorage.getItem(k)).plan.destination);
   // Preserve the snapshot even when the draft is removed during navigation.
   sessionStorage.setItem('test:pip-activation',JSON.stringify(trace));
  },{capture:true,once:true});
  return priorFocus;
 });
 assert.equal(evidence,true,'country stays focused until the explicit Save press');
 assert.deepEqual(await saved(p),[],'typing is not approval to save');
 await save.click();
 await p.getByRole('status').filter({hasText:'Trip saved'}).waitFor();
 const trace=await p.evaluate(()=>JSON.parse(sessionStorage.getItem('test:pip-activation')));
 assert.deepEqual(trace,{priorFocus:true,pressed:1,blurred:1,clicked:1,savedBeforeClick:0,country:'Ireland',destinations:['Ballina, Ireland']});
 await p.reload();
 await p.getByRole('region',{name:'Schedule',exact:true}).getByRole('heading',{name:'River walk',exact:true}).waitFor();
 assert.equal((await saved(p))[0].destination,'Ballina, Ireland');
});
