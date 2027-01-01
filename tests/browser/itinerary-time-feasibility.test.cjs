const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));

for(const width of [390,1440])test('late Paris day offers plausible local times, preserves unplaced stops, and allows an explicit move at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce',isMobile:width===390,hasTouch:width===390});
 page.setDefaultTimeout(12000);const calls=[];
 await page.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!==base.origin)return r.abort();
  if(u.pathname.startsWith('/api/')){calls.push(u.pathname);return r.fulfill({status:503,json:{}});}
  return r.continue();
 });
 await page.addInitScript(()=>{
  if(localStorage.getItem('wander.pip.itineraries.v1'))return;
  const city={name:'Paris, France',country:'FR',lat:48.8566,lng:2.3522,zone:'Europe/Paris'};
  const rows=[
   ['7th arrondissement','10:30','Sightseeing',48.855,2.350],
   ['Restaurant de la Cordonnerie','12:30–13:30','Food',48.855,2.344],
   ['Restaurant Guy Savoy','18:30–19:30','Reservation',48.856,2.337],
   ['Louvre','','Museum',48.8606,2.3376],
   ['Sainte-Chapelle','','Sightseeing',48.8554,2.345],
   ['Panthéon','','Museum',48.8462,2.346],
   ['Arc de Triomphe','','Sightseeing',48.8738,2.295],
   ['Les Invalides','','Sightseeing',48.855,2.312],
   ['Disneyland Paris','','Theme park',48.872,2.775]
  ];
  const items=rows.map(([title,time,category,latitude,longitude],i)=>({id:'stop-'+i,title,time,category,estimate:null,place:{id:'qa-'+i,name:title,latitude,longitude}}));
  const startDate=new Date(Date.now()+45*86400000).toISOString().slice(0,10);
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'paris-feasibility-qa',name:'Paris late-day QA',destination:city.name,destinationCity:city,startDate,currency:'EUR',budget:0,source:'manual',accommodation:'',transport:'Walk',days:[{id:'day1',day:1,items},{id:'day2',day:2,items:[]}]}]));
 });
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0].days);
 await page.goto(base.origin+'/trip/pip/paris-feasibility-qa');
 const pip=page.getByRole('button',{name:'Let Pip suggest times',exact:true});
 const form=page.getByRole('form',{name:'Set stop times'});await pip.waitFor();
 const before=await read();
 assert.equal(before[0].items.length,9);
 if(process.env.ITINERARY_TIME_PROOF)await page.screenshot({path:process.env.ITINERARY_TIME_PROOF+'/paris-feasibility-before-'+width+'.png',animations:'disabled'});
 await pip.click();await form.waitFor();
 assert.match(await form.innerText(),/No suitable time yet/i);
 // The saved anchors leave a useful afternoon gap. Do not fill only the late evening.
 assert.equal(await form.getByLabel('Time for Disneyland Paris',{exact:true}).inputValue(),'');
 const louvre=await form.getByLabel('Time for Louvre',{exact:true}).inputValue();
 assert.ok(louvre&&louvre<'18:30','Louvre fits before fixed dinner');
 for(const title of ['Louvre','Sainte-Chapelle','Panthéon','Arc de Triomphe','Les Invalides']){
  const until=await form.getByLabel('End time for '+title,{exact:true}).inputValue();
  assert.ok(!until||until<='18:30',title+' must not be assigned an invented late museum visit: '+until);
 }
 assert.ok(await form.getByRole('button',{name:/Discard draft and move/i}).count()>0);
 assert.deepEqual(await read(),before);
 if(process.env.ITINERARY_TIME_PROOF)await page.screenshot({path:process.env.ITINERARY_TIME_PROOF+'/paris-feasibility-draft-'+width+'.png',animations:'disabled'});
 // Choosing another day is a separate confirmation, never a draft auto-save.
 await form.getByRole('button',{name:/Discard draft and move/i}).first().click();
 const move=page.getByRole('form',{name:'Move stop',exact:true});await move.waitFor();
 assert.deepEqual(await read(),before);
 await move.getByRole('button',{name:'Cancel',exact:true}).click();
 await pip.click();await form.waitFor();
 const save=form.getByRole('button',{name:'Save times',exact:true});
 assert.equal(await save.isDisabled(),true);
 const review=form.getByRole('checkbox',{name:/reviewed the proposed visit times/});
 const order=form.getByRole('checkbox',{name:/Use this order with the suggested times/i});
 await review.check();
 assert.equal(await save.isDisabled(),true,'suggested order requires separate confirmation');
 await order.check();
 if(!await review.isChecked())await review.check();
 assert.equal(await save.isEnabled(),true);
 await save.click();
 const undo=page.getByRole('button',{name:'Undo time changes',exact:true});await undo.waitFor();
 const after=await read();
 assert.equal(after[0].items.length,9);
 assert.deepEqual(after[0].items.map(i=>i.id).sort(),before[0].items.map(i=>i.id).sort());
 const anchors=after[0].items.filter(i=>['stop-0','stop-1','stop-2'].includes(i.id));
 assert.deepEqual(anchors,before[0].items.slice(0,3));
 assert.deepEqual(after[0].items.find(i=>i.id==='stop-8'),before[0].items[8]);
 assert.ok(after[0].items.findIndex(i=>i.id==='stop-3')<after[0].items.findIndex(i=>i.id==='stop-2'));
 assert.deepEqual(after[1],before[1]);
 assert.ok(after[0].items.find(i=>i.id==='stop-3').time);
 assert.match(await page.getByText('Needs another time or day',{exact:false}).first().innerText(),/Needs another time or day/i);
 if(process.env.ITINERARY_TIME_PROOF)await page.screenshot({path:process.env.ITINERARY_TIME_PROOF+'/paris-feasibility-saved-'+width+'.png',animations:'disabled'});
 await undo.click();await pip.waitFor();
 assert.deepEqual(await read(),before);
 // Save a second draft, then explicitly move a remaining unplaced visit;
 // nothing else is removed or copied, and destination retains the same ID.
 await pip.click();await form.waitFor();
 await order.check();await review.check();
 await save.click();await undo.waitFor();
 const priorMove=await read();
 await page.getByLabel('Needs another time or day',{exact:true}).locator('summary').click();
 if(process.env.ITINERARY_TIME_PROOF)await page.screenshot({path:process.env.ITINERARY_TIME_PROOF+'/paris-feasibility-deferred-'+width+'.png',animations:'disabled'});
 await page.getByRole('button',{name:'Move Disneyland Paris to another day',exact:true}).click();
 await move.waitFor();assert.deepEqual(await read(),priorMove);
 await move.getByLabel('Move to',{exact:true}).selectOption('day2');
 await move.getByRole('button',{name:'Confirm move',exact:true}).click();
 await move.waitFor({state:'hidden'});
 const moved=await read();
 assert.deepEqual(moved[0].items,priorMove[0].items.filter(i=>i.id!=='stop-8'));
 assert.deepEqual(moved[1].items,[priorMove[0].items.find(i=>i.id==='stop-8')]);
 assert.equal(moved.reduce((n,d)=>n+d.items.length,0),9);
 assert.ok(!calls.some(path=>/route-estimate|travel-agent/.test(path)),calls.join(','));
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

test('repair already saved unsuitable times only after selecting those visits and confirming, with exact undo',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce',isMobile:true,hasTouch:true});
 page.setDefaultTimeout(12000);const calls=[];
 await page.route('**/*',r=>{
  const u=new URL(r.request().url());if(u.origin!==base.origin)return r.abort();
  if(u.pathname.startsWith('/api/')){calls.push(u.pathname);return r.fulfill({status:503,json:{}});}
  return r.continue();
 });
 await page.addInitScript(()=>{
  if(localStorage.getItem('wander.pip.itineraries.v1'))return;
  const city={name:'Paris, France',country:'FR',lat:48.8566,lng:2.3522,zone:'Europe/Paris'};
  const rows=[
   ['7th arrondissement','10:30','Sightseeing',48.855,2.350],
   ['Restaurant de la Cordonnerie','12:30–13:30','Food',48.855,2.344],
   ['Louvre','14:00–15:00','Museum',48.8606,2.3376],
   ['Sainte-Chapelle','15:30–16:15','Sightseeing',48.8554,2.345],
   ['Panthéon','16:35–17:20','Museum',48.8462,2.346],
   ['Booked dinner','18:30–19:30','Reservation',48.856,2.337],
   ['Arc de Triomphe','20:00–20:30','Sightseeing',48.8738,2.295],
   ['Les Invalides','22:30–23:15','Sightseeing',48.855,2.312],
   ['Disneyland Paris','23:15–23:59','Theme park',48.872,2.775]
  ];
  const items=rows.map(([title,time,category,latitude,longitude],i)=>({id:'stop-'+i,title,time,category,estimate:null,place:{id:'qa-'+i,name:title,latitude,longitude}}));
  const startDate=new Date(Date.now()+45*86400000).toISOString().slice(0,10);
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'paris-feasibility-repair',name:'Paris saved late-day QA',destination:city.name,destinationCity:city,startDate,currency:'EUR',budget:0,source:'manual',accommodation:'',transport:'Walk',days:[{id:'day1',day:1,items},{id:'day2',day:2,items:[]}]}]));
 });
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1'))[0].days);
 await page.goto(base.origin+'/trip/pip/paris-feasibility-repair');
 const pip=page.getByRole('button',{name:'Let Pip suggest times',exact:true});
 const form=page.getByRole('form',{name:'Set stop times'});await pip.waitFor();
 const before=await read();
 assert.ok(before[0].items.every(i=>i.time));
 const save=form.getByRole('button',{name:'Save times',exact:true});
 const draft=async()=>{
  await pip.click();await form.waitFor();assert.equal(await save.isDisabled(),true);
  await form.getByText('Replan flexible times',{exact:true}).click();
  assert.equal(await form.getByRole('checkbox',{name:/Booked dinner/}).count(),0);
  await form.getByRole('checkbox',{name:/Les Invalides.*22:30/}).check();
  await form.getByRole('checkbox',{name:/Disneyland Paris.*23:15/}).check();
  await form.getByRole('button',{name:'Replan selected times',exact:true}).click();
  assert.deepEqual(await read(),before);
  const time=await form.getByLabel('Time for Les Invalides',{exact:true}).inputValue();
  const end=await form.getByLabel('End time for Les Invalides',{exact:true}).inputValue();
  assert.ok(!time||time<'18:00');
  assert.ok(!end||end<='18:00');
  assert.equal(await form.getByLabel('Time for Disneyland Paris',{exact:true}).inputValue(),'');
  assert.match(await form.innerText(),/No suitable time yet/);
  assert.equal(await save.isDisabled(),true);
 };
 await draft();
 await form.getByRole('button',{name:'Cancel',exact:true}).click();
 assert.deepEqual(await read(),before);
 await draft();
 const order=form.getByRole('checkbox',{name:/Use this order with the suggested times/i});
 if(await order.count())await order.check();
 const review=form.getByRole('checkbox',{name:/reviewed the proposed visit times/});
 await review.check();
 // Even after reviewing, the bad original clocks cannot be cleared without
 // the distinct affirmative acknowledgement to leave selected visits untimed.
 assert.equal(await save.isDisabled(),true);
 const clear=form.getByRole('checkbox',{name:/Leave the [0-9]+ selected visits without a time/});
 assert.equal(await clear.isChecked(),false);await clear.check();
 assert.equal(await save.isEnabled(),true);
 if(process.env.ITINERARY_TIME_PROOF)await page.screenshot({path:process.env.ITINERARY_TIME_PROOF+'/paris-saved-repair-draft-390.png',animations:'disabled'});
 await save.click();
 const undo=page.getByRole('button',{name:'Undo time changes',exact:true});await undo.waitFor();
 const after=await read(),items=after[0].items;
 assert.equal(items.length,9);
 assert.deepEqual(items.filter(i=>!['stop-7','stop-8'].includes(i.id)),before[0].items.slice(0,7));
 assert.deepEqual(after[1],before[1]);
 assert.equal(items.find(i=>i.id==='stop-8').time,'');
 assert.notEqual(items.find(i=>i.id==='stop-7').time,before[0].items[7].time);
 for(const id of ['stop-7','stop-8']){
  const original=before[0].items.find(i=>i.id===id),updated=items.find(i=>i.id===id);
  assert.deepEqual({...updated,time:original.time},original,'only selected time may change');
 }
 await undo.click();await pip.waitFor();assert.deepEqual(await read(),before);
 assert.ok(!calls.some(path=>/route-estimate|travel-agent/.test(path)),calls.join(','));
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});
