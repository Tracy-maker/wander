const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
test('My Journeys caps new active trips at three without discarding any saved trip',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:850},reducedMotion:'reduce'});
 const key='wander.pip.itineraries.v1';
 const trips=['Perth, Australia','Tokyo, Japan','Melbourne, Australia'].map((destination,i)=>({
  id:'journey-'+i,name:'Trip '+i,destination,startDate:'2027-0'+(i+2)+'-10',currency:'AUD',budget:0,source:'manual',days:[{id:'d1',day:1,items:[]}]
 }));
 await page.addInitScript(({key,trips})=>{
  if(!localStorage.getItem(key)){
   localStorage.setItem(key,JSON.stringify(trips));
   localStorage.setItem('wander.trip.lifecycle.v1.journey-0',JSON.stringify({stage:'traveling'}));
  }
 },{key,trips});
 await page.route('**/*',r=>new URL(r.request().url()).origin===base.origin&&!r.request().url().includes('/api/')?r.continue():r.abort());
 await page.goto(base.origin+'/trip');
 const shelf=page.getByRole('region',{name:'Saved itineraries'});
 const status=shelf.getByText('In progress',{exact:true});
 await status.waitFor();
 const head=await status.locator('..').boundingBox();
 const badge=await status.boundingBox();
 assert.ok(head.x+head.width-(badge.x+badge.width)<3,'status badge stays at right');
 assert.equal(await page.getByRole('link',{name:'Add a trip',exact:true}).count(),0);
 await page.getByText(/Archive one in My Journeys/).waitFor();
 assert.equal(await page.getByRole('link',{name:'Make a trip',exact:true}).count(),0);
 await page.goto(base.origin+'/trip#trip-starter');
 await page.getByRole('heading',{name:'Trip limit reached'}).waitFor();
 assert.equal(await page.getByRole('form',{name:'Create a starter itinerary'}).count(),0);
 await shelf.getByRole('link',{name:/Trip 1$/}).click();
 await page.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'My Memories'}).click();
 await page.getByRole('button',{name:'Archive trip',exact:true}).click();
 await page.getByRole('button',{name:'Confirm archive',exact:true}).click();
 await page.getByRole('region',{name:'Trip summary'}).waitFor();
 await page.goto(base.origin+'/trip');
 await page.getByText('Archived trips (1)',{exact:true}).click();
 await page.getByRole('region',{name:'Archived itineraries'}).getByRole('link',{name:/Trip 1$/}).waitFor();
 await page.getByRole('link',{name:'Make a trip',exact:true}).click();
 await page.getByRole('form',{name:'Create a starter itinerary'}).waitFor();
 assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),trips);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});
