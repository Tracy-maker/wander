const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Use an isolated local server.');
const key='wander.pip.itineraries.v1';
async function fixture(t,width,rows=[]){
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:width<600?667:900},hasTouch:width<600,isMobile:width<600});
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await page.addInitScript(({rows,key})=>{
  if(sessionStorage.getItem('make-trip-fixture'))return;
  sessionStorage.setItem('make-trip-fixture','1');
  localStorage.setItem(key,JSON.stringify(rows));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',currencyManual:true,saved:[{id:'tokyo-temple',kind:'attraction',name:'Temple fixture',latitude:35.7148,longitude:139.7967}]}));
 },{rows,key});
 await page.goto(base+'/trip#trip-starter');
 const form=page.getByRole('form',{name:'Create a starter itinerary'}),feedback=page.getByRole('region',{name:'Review your trip'});
 return {page,form,feedback,read:()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key)};
}
for(const width of [390,1280])test('manual changes preserve invalid day selections, cancel resets, and repeated save writes once at '+width,async t=>{
 const {page,form,feedback,read}=await fixture(t,width);
 const departure=form.getByLabel('Departure city',{exact:true});
 const destination=form.getByLabel('Destination',{exact:true});
 const date=form.getByLabel('Start date',{exact:true});
 async function fillRoute(){
  await departure.fill('Sydney, Australia');
  await departure.press('Tab');
  await destination.fill('Tokyo');
  // The list is lazy. Select the actual in-app city suggestion before assigning
  // a favorite, so a blurred text draft or late list can’t change this fixture.
  await form.getByRole('option',{name:'Tokyo, Japan',exact:true}).click();
  await date.fill('2030-01-02');
  await date.press('Tab');
  assert.equal(await departure.inputValue(),'Sydney, Australia');
  assert.equal(await destination.inputValue(),'Tokyo, Japan');
  assert.equal(await date.inputValue(),'2030-01-02');
 }
 await fillRoute();
 await form.getByText('Optional trip details',{exact:true}).click();
 await form.getByText('Add places or draft with Pip',{exact:true}).click();
 await form.getByLabel('Where you’re staying (optional)').fill('Cancelled hotel fixture');
 const select=form.getByRole('combobox',{name:'Day for Temple fixture'});
 await select.selectOption({label:'Day 2'});
 assert.equal(await select.inputValue(),'2');
 await select.press('Tab');
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 await feedback.getByRole('listitem').filter({hasText:/Day 2 .*2030-01-03: Temple fixture/}).waitFor();
 assert.equal(await feedback.getByRole('heading',{name:'Review your trip'}).evaluate(h=>h===document.activeElement),true);
 assert.deepEqual(await read(),[]);
 await form.getByLabel('Days',{exact:true}).fill('1');
 assert.equal(await select.inputValue(),'2');
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 await form.getByRole('alert').filter({hasText:'day outside these dates'}).waitFor();
 assert.deepEqual(await read(),[]);
 await form.getByRole('link',{name:'Cancel',exact:true}).click();
 await page.getByRole('link',{name:'Make a trip',exact:true}).click();
 assert.equal(await form.getByLabel('Destination',{exact:true}).inputValue(),'');
 assert.equal(await form.getByLabel('Where you’re staying (optional)').inputValue(),'');
 assert.equal(await feedback.count(),0);
 await fillRoute();
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 await feedback.getByRole('button',{name:'Save to My Trip',exact:true}).evaluate(el=>{el.click();el.click();});
 await page.getByRole('status').filter({hasText:'Trip saved'}).waitFor();
 assert.equal((await read()).length,1);
});
test('a shelf filled after review shows the save error beside Save and leaves data unchanged',async t=>{
 const rows=Array.from({length:12},(_,i)=>({id:'legacy-'+i,name:'Legacy '+i,destination:'Auckland',currency:'NZD',budget:0,startDate:'2028-01-02',days:[{items:[]}]}));
 const {page,form,feedback,read}=await fixture(t,390);
 await form.getByLabel('Destination',{exact:true}).fill('Tokyo');
 await form.getByLabel('Start date',{exact:true}).fill('2030-01-02');
 if(!await form.getByLabel('Departure city',{exact:true}).inputValue())await form.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 const save=feedback.getByRole('button',{name:'Save to My Trip',exact:true});
 await save.waitFor();
 await page.evaluate(({key,rows})=>localStorage.setItem(key,JSON.stringify(rows)),{key,rows});
 await save.click();
 const alert=feedback.getByRole('alert').filter({hasText:'up to 3 active trips'});
 await alert.waitFor();
 assert.equal(await alert.evaluate(el=>el===document.activeElement),true);
 assert.deepEqual(await read(),rows);
});

for(const width of [320,390,1280])test('manual trip actions stay discoverable without city lookup and the save action is above optional suggestions at '+width,async t=>{
 const rows=width===390?[{id:'kept',name:'Existing trip',destination:'Auckland, New Zealand',currency:'NZD',budget:0,startDate:'2029-12-05',days:[{items:[]}]}]:[];
 const {page,form,feedback,read}=await fixture(t,width,rows);
 await form.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
 const review=form.getByRole('button',{name:'Review trip',exact:true});
 const draft=form.getByRole('button',{name:'Draft with Pip',exact:true});
 assert.equal(await review.isVisible(),true);
 assert.equal(await draft.isVisible(),true);
 await form.getByLabel('Destination',{exact:true}).fill('Luang Prabang, Laos');
 await form.getByLabel('Start date',{exact:true}).fill('2030-01-04');
 assert.equal(await draft.isVisible(),true);
 const required=await form.locator('input:required:visible').evaluateAll(rows=>rows.map(r=>r.name));
 assert.deepEqual(required,['departure-city','destination','start-date','duration']);
 await form.getByText('Add places or draft with Pip',{exact:true}).click();
 assert.equal(await draft.isEnabled(),true);
 await form.getByText('Add places or draft with Pip',{exact:true}).click();
 await draft.click();
 await form.getByRole('alert').filter({hasText:'Confirm the destination from city suggestions'}).waitFor();
 assert.deepEqual(await read(),rows,'unresolved automatic city never saves a blank trip');
 await form.getByLabel('Destination',{exact:true}).press('Enter');
 const save=feedback.getByRole('button',{name:'Save to My Trip',exact:true});
 await save.waitFor();
 const heading=feedback.getByRole('heading',{name:'Review your trip'});
 const [h,s,day]=await Promise.all([heading.boundingBox(),save.boundingBox(),feedback.getByRole('list').boundingBox()]);
 assert.ok(h&&s&&day&&s.y>=h.y&&s.y<day.y&&s.height>=44);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await save.click();
 await page.getByRole('status').filter({hasText:'Trip saved'}).waitFor();
 const saved=await read();
 assert.equal(saved.length,rows.length+1);
 assert.equal(saved.filter(x=>x.destination==='Luang Prabang, Laos').length,1);
 if(rows.length)assert.ok(saved.some(x=>x.id==='kept'));
});
