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
 await form.getByLabel('Destination',{exact:true}).fill('Tokyo');
 await form.getByLabel('Start date',{exact:true}).fill('2030-01-02');
 await form.getByLabel('Where you’re staying (optional)').fill('Cancelled hotel fixture');
 const select=form.getByRole('combobox',{name:'Day for Temple fixture'});
 await select.selectOption('2');
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 await feedback.getByText(/Day 2 .*Temple fixture/).waitFor();
 await form.getByRole('button',{name:'1 day',exact:true}).click();
 assert.equal(await select.inputValue(),'2');
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 await form.getByRole('alert').filter({hasText:'day outside these dates'}).waitFor();
 assert.deepEqual(await read(),[]);
 await form.getByRole('link',{name:'Cancel',exact:true}).click();
 await page.getByRole('link',{name:'Make a trip',exact:true}).click();
 assert.equal(await form.getByLabel('Destination',{exact:true}).inputValue(),'');
 assert.equal(await form.getByLabel('Where you’re staying (optional)').inputValue(),'');
 assert.equal(await feedback.count(),0);
 await form.getByLabel('Destination',{exact:true}).fill('Tokyo');
 await form.getByLabel('Start date',{exact:true}).fill('2030-01-02');
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 await feedback.getByRole('button',{name:'Save to My Trip',exact:true}).evaluate(el=>{el.click();el.click();});
 await page.getByRole('status').filter({hasText:'Trip saved'}).waitFor();
 assert.equal((await read()).length,1);
});
test('a full device shelf shows the save error beside Save and leaves data unchanged',async t=>{
 const rows=Array.from({length:12},(_,i)=>({id:'legacy-'+i,name:'Legacy '+i,destination:'Auckland',currency:'NZD',budget:0,startDate:'2030-01-02',days:[{items:[]}]}));
 const {form,feedback,read}=await fixture(t,390,rows);
 await form.getByLabel('Destination',{exact:true}).fill('Tokyo');
 await form.getByLabel('Start date',{exact:true}).fill('2030-01-02');
 await form.getByLabel('Travel day',{exact:true}).selectOption('separate');
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 await feedback.getByRole('button',{name:'Save to My Trip',exact:true}).click();
 const alert=feedback.getByRole('alert');
 await alert.waitFor();
 assert.equal(await alert.evaluate(el=>el===document.activeElement),true);
 assert.deepEqual(await read(),rows);
});
