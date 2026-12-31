const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));

function line(points){
 let out='',previous=[0,0];
 for(const p of points)p.forEach((v,i)=>{const next=Math.round(v*1e5),delta=next-previous[i];previous[i]=next;let n=delta<0?-delta*2-1:delta*2;while(n>=32){out+=String.fromCharCode(63+32+(n%32));n=Math.floor(n/32);}out+=String.fromCharCode(63+n);});
 return out;
}
for(const [width,mode,scenario,count=9] of [[390,'checked','sleep'],[1440,'checked','sleep'],[390,'outage','sleep'],[390,'checked','walk'],[1440,'checked','walk'],[390,'outage','walk'],[390,'checked','walk',3],[390,'outage','walk',3]])test((scenario==='sleep'?'Sleep more':'Walk less 70 minutes')+' retains useful visits for a mixed-time '+count+'-stop day at '+width+' ('+mode+')',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce',timezoneId:'Europe/Paris'});
 page.setDefaultTimeout(15000);
 await page.clock.setFixedTime(new Date('2027-01-02T09:00:00Z'));
 const calls=[];
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());if(u.origin!==base.origin)return route.abort();
  if(u.pathname==='/api/route-estimate'){
   const q=route.request().postDataJSON();calls.push(q);if(mode==='outage')return route.fulfill({status:503,json:{}});
   // Controlled network fixture: valid local links, but the far Disney
   // connection cannot fit a late city day. No actual provider/quota use.
   const far=[q.origin,q.destination].some(p=>p[1]>2.5);
   const totalSeconds=far?7*60*60:8*60,distance=far?27000:530;
   return route.fulfill({json:{status:'ok',coverage:'network',region:'fixture',routes:[{totalSeconds,arriveAt:q.date+'T09:08:00',legs:[{mode:'WALK',distance,geometrySource:'street_network',legGeometry:{points:line([q.origin,q.destination])}}]}]}});
  }
  return u.pathname.startsWith('/api/')?route.fulfill({status:503,json:{}}):route.continue();
 });
 await page.addInitScript(count=>{
  const rows=[
   ['marais','[[Paris/7th arrondissement#Q243]]','10:30','Sightseeing',48.855,2.350],
   ['lunch','Restaurant de la Cordonnerie','12:30–13:30','Food',48.855,2.344],
   ['louvre','Louvre','','Museum',48.8606,2.3376],
   ['chapelle','Sainte-Chapelle','','Indoor',48.8554,2.345],
   ['pantheon','Panthéon','','Sightseeing',48.8462,2.346],
   ['arc','Arc de Triomphe','','Sightseeing',48.8738,2.295],
   ['eiffel','Eiffel Tower','','Sightseeing',48.8584,2.2945],
   ['disney','Disneyland Paris','','Sightseeing',48.872,2.775],
   ['tuileries','Jardin des Tuileries','','Outdoor',48.863,2.327],
  ];
  const items=rows.slice(0,count).map(([id,title,time,category,latitude,longitude])=>({id,title,time,category,estimate:null,place:{id:'qa-'+id,name:title,latitude,longitude}}));
  const city={name:'Paris, France',country:'FR',lat:48.8566,lng:2.3522,zone:'Europe/Paris'};
  const plan={id:'paris-qa',name:'Paris mixed-time QA',destination:city.name,startDate:'2027-03-15',currency:'AUD',budget:0,source:'manual',accommodation:'',transport:'Walk',destinationCity:city,days:[{id:'day1',day:1,items}]};
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([plan]));
  localStorage.setItem('wander.trip.map-city.v1.paris-qa',JSON.stringify({destination:plan.destination,city}));
 },count);
 await page.goto(base.origin+'/trip/pip/paris-qa?view=what-if');
 const panel=page.getByRole('region',{name:'What If?',exact:true});
 await panel.getByRole('button',{name:scenario==='sleep'?'Sleep more':'Walk less',exact:true}).click();
 const snapshot=()=>page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1'));
 const before=await snapshot();
 if(scenario==='walk'){
  await panel.getByLabel('Goal by').selectOption('min');await panel.getByLabel('Reduce walking by (min)').fill('70');
  await panel.getByRole('button',{name:'Compare shorter day'}).click();
  const result=panel.getByRole('region',{name:'Scenario comparison',exact:true});
  await result.getByRole('table',{name:'Plan comparison'}).waitFor();
  const metrics=result.getByRole('table',{name:'Plan comparison'});
  const values=async label=>metrics.getByRole('rowheader',{name:label,exact:true}).locator('..').locator('[data-comparison-value]').allTextContents();
  const stops=await values('Stops');assert.equal(stops[0],String(count));
  const goal=await result.getByLabel('Goal outcome').innerText();
  if(mode==='outage'){assert.equal(stops[1],String(count));assert.match(goal,/not verified|cannot be verified/i);assert.equal(await result.getByRole('button',{name:'Use this plan',exact:true}).count(),0);}
  else {assert.equal(stops[1],String(count-1));assert.match(goal,count===9?/Goal met.*checked walking legs/i:/Goal not met.*checked walking legs/i);if(count===9)assert.match(await result.getByRole('region',{name:'What changed'}).innerText(),/Left out: Disneyland Paris/);}
  assert.deepEqual(await snapshot(),before);assert.ok(new Set(calls.map(q=>JSON.stringify([q.origin,q.destination,q.date,q.time]))).size<=12);
  if(count===9&&process.env.WANDER_SLEEP_PROOF){await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0);});await page.screenshot({path:process.env.WANDER_SLEEP_PROOF+'/walk-'+width+'-'+mode+'.png',fullPage:true});}
  if(mode==='checked'&&count===9){
   const apply=result.getByRole('button',{name:'Use this plan',exact:true});assert.equal(await apply.count(),1);assert.ok(await apply.isDisabled());
   const saved=await values('Walking time (estimated)');assert.match(saved[0],/888 min/);assert.match(saved[1],/56 min/);
   assert.match(await result.getByRole('region',{name:'Suggested schedule list'}).innerText(),/Proposed estimated visit time/);
   await result.getByRole('checkbox',{name:/reviewed the draft times/}).check();await apply.click();
   await panel.getByRole('button',{name:'Undo last change'}).waitFor();const updated=JSON.parse(await snapshot())[0];
   assert.equal(updated.days[0].items.length,8);assert.ok(!updated.days[0].items.some(i=>i.id==='disney'));assert.equal(updated.whatIfDeferred[0].stop.id,'disney');
   await panel.getByRole('button',{name:'Undo last change'}).click();await panel.getByText('Original plan restored.').waitFor();
   assert.deepEqual(JSON.parse(await snapshot())[0].days,JSON.parse(before)[0].days);
  }
  return;
 }
 await panel.getByRole('button',{name:'2 hours',exact:true}).click();
 assert.equal(await panel.getByLabel('When should the day end?').inputValue(),'flexible','an unknown final end must not silently use the lunchtime end as cutoff');
 await panel.getByRole('button',{name:'Preview a later start'}).click();
 const result=panel.getByRole('region',{name:'Timing comparison',exact:true});
 const metrics=result.getByRole('table',{name:'Plan comparison'});
 await metrics.waitFor();
 const values=async label=>metrics.getByRole('rowheader',{name:label,exact:true}).locator('..').locator('[data-comparison-value]').allTextContents();
 const stops=await values('Stops');
 assert.equal(stops[0],'9');assert.ok(Number(stops[1])>=5,'the preview must not collapse a missing-time city day into a meal alone');
 assert.equal((await values('Start'))[0],'10:30');
 assert.ok((await values('Finish'))[0].includes('Not set'));
 assert.match((await values('Scheduled meals & rest'))[0],/60 min/);
 assert.match((await values('Scheduled visits'))[0],/without duration/);
 const apply=result.getByRole('button',{name:'Use this plan',exact:true});
 if(mode==='outage'){
  assert.equal(stops[1],'9','unavailable routes are not evidence for deleting visits');
  assert.equal(await apply.count(),0,'unverified route/estimated schedule is never applicable');
  assert.ok(await result.getByText(/preview, not a verified itinerary/).isVisible());
 }else{
  assert.equal(stops[1],'8','only the verified long-route outlier is set aside');
  assert.match(await result.getByRole('region',{name:'What changed'}).innerText(),/Left out: Disneyland Paris/);
  assert.equal(await apply.count(),1);
  assert.ok(await apply.isDisabled(),'estimated times require explicit user review even after route checks');
 }
 assert.match(await result.locator('[aria-label="Goal outcome"]').innerText(),/not confirmed|needs review|cannot be verified/);
 const originalSchedule=result.getByRole('region',{name:'Original schedule list'}),suggestedSchedule=result.getByRole('region',{name:'Suggested schedule list'});
 await originalSchedule.waitFor();await suggestedSchedule.waitFor();
 assert.match(await originalSchedule.innerText(),/10:30 \(end not set\)/);
 assert.match(await originalSchedule.innerText(),/12:30–13:30 · Restaurant de la Cordonnerie/);
 assert.match(await originalSchedule.innerText(),/Time not set · Louvre/);
 assert.doesNotMatch(await originalSchedule.innerText(),/\[\[Paris/,'malformed legacy name is displayed safely without rewriting the saved record');
 assert.match(await suggestedSchedule.innerText(),/12:30–\d{2}:\d{2}/);
 assert.match(await suggestedSchedule.innerText(),/Louvre/);
 assert.match(await suggestedSchedule.innerText(),/estimated|Estimated/);
 assert.ok(await suggestedSchedule.getByRole('listitem').count()>=5);
 assert.ok(new Set(calls.map(q=>JSON.stringify([q.origin,q.destination,q.date,q.time]))).size<=12);
 assert.deepEqual(await snapshot(),before);
 if(process.env.WANDER_SLEEP_PROOF){
  await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0);});
  await page.screenshot({path:process.env.WANDER_SLEEP_PROOF+'/after-'+width+'-'+mode+'.png',fullPage:true});
 }
 if(mode==='checked'){await result.getByRole('checkbox',{name:/reviewed the draft times/}).check();await apply.click();await panel.getByRole('button',{name:'Undo last change'}).waitFor();const updated=JSON.parse(await snapshot())[0];assert.equal(updated.days[0].items.length,8);assert.ok(!updated.days[0].items.some(i=>i.id==='disney'));assert.equal(updated.whatIfDeferred[0].stop.id,'disney');await panel.getByRole('button',{name:'Undo last change'}).click();await panel.getByText('Original plan restored.').waitFor();assert.deepEqual(JSON.parse(await snapshot())[0].days,JSON.parse(before)[0].days);}
});
