const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname));
const savedKey='wander.pip.itineraries.v1';
const question='Plan a 2-day trip to Kyoto, Japan starting 2027-03-20 for 2 travelers with total budget AUD 800, Balanced, gardens and museums, vegetarian only, walk less.';
const original='Use Kyoto City Bus or Subway for local travel; purchase a 2-day tourist pass; consider a taxi for sh'+' [synthetic regression continuation: check official transport options before travel.]';
const manual='Flight to Kansai, rail to Kyoto, local transport for sightseeing. Check official fare and accessibility information. Allow time for transfers and breaks.';
const edited=manual+' Keep the final transfer flexible.';
const fixture={destination:'Kyoto, Japan',budget:800,currency:'AUD',startDate:'2027-03-20',transport:original,days:[{items:[{title:'Park visit',time:'10:00',category:'Sightseeing',estimate:null}]},{items:[{title:'Museum visit',time:'10:00',category:'Sightseeing',estimate:null}]}]};
for(const width of [320,1280])test('Pip transport notes retain longer content and manual edits with no layout overflow at '+width,async t=>{
 const {runTravelAgent}=await import('../../server/travel-agent.mjs');
 const {MAX_TRANSPORT_NOTE_LENGTH}=await import('../../src/utils/pipItinerary.mjs');
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width,height:900}});p.setDefaultTimeout(15000);
 let calls=0;
 await p.route('**/*',async r=>{
  const url=new URL(r.request().url());
  if(url.pathname==='/api/travel-agent'){calls++;const result=await runTravelAgent(r.request().postDataJSON(),{complete:async()=>({content:JSON.stringify(fixture)})});return r.fulfill({json:result})}
  if(url.origin!==new URL(base).origin)return r.abort();
  if(url.pathname.startsWith('/api/'))return r.fulfill({status:503,json:{}});
  return r.continue();
 });
 await p.goto(base+'/trip');await p.getByRole('button',{name:'Ask Pip',exact:true}).click();
 const chat=p.getByRole('complementary',{name:'Pip travel assistant'});
 await chat.getByRole('textbox',{name:'Ask Pip'}).fill(question);await chat.getByRole('button',{name:'Send',exact:true}).click();
 await p.waitForURL('**/trip/draft/*');await p.getByText('Travel notes (optional)',{exact:true}).click();
 const field=p.getByRole('textbox',{name:'Transport (optional)',exact:true});
 async function layout(){
  const bounds=await field.evaluate(el=>{const r=el.getBoundingClientRect();return {tag:el.tagName,max:el.maxLength,height:r.height,left:r.left,right:r.right,viewport:innerWidth,scroll:document.documentElement.scrollWidth};});
  assert.equal(bounds.tag,'TEXTAREA');assert.equal(bounds.max,MAX_TRANSPORT_NOTE_LENGTH);
  assert.ok(bounds.height>=44&&bounds.left>=0&&bounds.right<=bounds.viewport+1&&bounds.scroll<=bounds.viewport+1,JSON.stringify(bounds));
 }
 await layout();assert.equal(await field.inputValue(),original);
 await field.fill(manual);await p.reload();await p.getByText('Travel notes (optional)',{exact:true}).click();
 assert.equal(await field.inputValue(),manual);
 assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]').length,savedKey),0);
 await p.getByRole('region',{name:'Trip draft',exact:true}).getByLabel('Departure city',{exact:true}).fill('Melbourne, Australia');
 await p.getByRole('button',{name:'Save to My Trip',exact:true}).click();await p.waitForURL('**/trip/pip/*');
 assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k))[0].transport,savedKey),manual);
 await p.getByRole('button',{name:'Stay & transport',exact:true}).click();
 const dialog=p.getByRole('dialog',{name:'Stay & transport',exact:true});
 await dialog.getByText(manual,{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'Edit stay & transport',exact:true}).click();await layout();
 assert.equal(await field.inputValue(),manual);await field.fill(edited);
 await dialog.getByRole('button',{name:'Save stay & transport',exact:true}).click();
 await dialog.getByRole('status').filter({hasText:'Stay and transport saved.'}).waitFor();
 await dialog.getByRole('button',{name:'Close',exact:true}).click();await p.reload();
 await p.getByRole('button',{name:'Stay & transport',exact:true}).click();
 await dialog.getByText(edited,{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'Edit stay & transport',exact:true}).click();
 assert.equal(await field.inputValue(),edited);assert.equal(calls,1);
});
