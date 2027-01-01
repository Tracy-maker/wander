const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
const key='wander.pip.review-draft.v1.timing-chat';
for(const width of [390,1440])test('AI chat review proposes safe timing but requires a choice and does not save a trip at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390,reducedMotion:'reduce'});
 page.setDefaultTimeout(12000);
 const calls=[];
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base.origin)return r.abort();if(u.pathname.startsWith('/api/')){calls.push(u.pathname);return r.fulfill({status:503,json:{}});}return r.continue();});
 await page.addInitScript(({key,width})=>{
  if(localStorage.getItem(key))return;
  const tokyo=width===1440,city=tokyo?{name:'Tokyo, Japan',country:'JP',lat:35.6762,lng:139.6503,zone:'Asia/Tokyo'}:{name:'Paris, France',country:'FR',lat:48.8566,lng:2.3522,zone:'Europe/Paris'};
  const names=tokyo?['Sensō-ji','Ginza','Tokyo National Museum','Ueno Park','Tokyo Disneyland','Asakusa','Meiji Shrine']:['Louvre','Sainte-Chapelle','Les Invalides','Panthéon','Disneyland Paris','Arc de Triomphe','Tuileries'];
  const rows=[
   ['Booked breakfast','09:00–09:30','Reservation'],
   [names[0],'10:00','Sightseeing'],
   [names[1],'11:00','Sightseeing'],
   ['Manual lunch','12:30–13:30','Food'],
   [names[2],'22:30–23:15','Museum'],
   [names[3],'','Sightseeing'],
   [names[4],'23:30','Theme park'],
   [names[5],'','Sightseeing'],
   [names[6],'','Sightseeing']
  ];
  const items=rows.map(([title,time,category],i)=>({id:'stop-'+i,title,time,category,estimate:null,place:{id:'qa-'+i,name:title,latitude:city.lat+i*.001,longitude:city.lng+i*.001+(i===6?.3:0)}}));
  const startDate=new Date(Date.now()+30*86400000).toISOString().slice(0,10);
  const plan={name:'Timing chat QA',destination:city.name,destinationCity:city,startDate,departureCity:'Sydney, Australia',currency:tokyo?'JPY':'EUR',budget:0,transport:'Walk',accommodation:'',days:[{id:'day1',day:1,items}]};
  localStorage.setItem(key,JSON.stringify({id:'timing-chat',kind:'chat',plan,confirmedOrigin:'Sydney, Australia',updated:Date.now(),persistent:true,timingReview:{protectedIds:['stop-3']}}));
 },{key,width});
 const read=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
 const trips=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wander.pip.itineraries.v1')||'[]'));
 await page.goto(base.origin+'/trip/draft/timing-chat');
 const panel=page.getByRole('region',{name:'Review draft timing',exact:true});
 await panel.waitFor();const before=await read();
 const save=page.getByRole('button',{name:'Save to My Trip',exact:true});
 assert.equal(await save.isDisabled(),true);
 const review=panel.getByRole('button',{name:'Review suggested timing',exact:true});
 await review.click();assert.match(await panel.innerText(),/Estimated visit time/);assert.match(await panel.innerText(),/No suitable time yet/);
 assert.deepEqual(await read(),before);assert.deepEqual(await trips(),[]);
 if(process.env.ITINERARY_TIME_PROOF)await page.screenshot({path:process.env.ITINERARY_TIME_PROOF+'/chat-initial-timing-'+width+'.png',animations:'disabled'});
 await panel.getByRole('button',{name:'Close comparison',exact:true}).click();
 assert.deepEqual(await read(),before);
 await review.click();
 if(width===390){
  await panel.getByRole('button',{name:'Use suggested visit times',exact:true}).click();
  await panel.waitFor({state:'hidden'});
  const after=await read();assert.equal(after.plan.days[0].items.length,9);
  assert.equal(after.timingReview.reviewed,true);
  assert.deepEqual(after.plan.days[0].items.filter(i=>['stop-0','stop-3'].includes(i.id)),before.plan.days[0].items.filter(i=>['stop-0','stop-3'].includes(i.id)));
  assert.equal(after.plan.days[0].items.find(i=>i.id==='stop-6').time,'');
  assert.notEqual(after.plan.days[0].items.find(i=>i.id==='stop-4').time,'22:30–23:15');
  assert.deepEqual(await trips(),[]);
  await page.reload();await save.waitFor();assert.deepEqual(await read(),after);
 }else{
  await panel.getByRole('button',{name:'Keep original times',exact:true}).click();
  await panel.waitFor({state:'hidden'});
  const kept=await read();assert.deepEqual(kept.plan,before.plan);assert.equal(kept.timingReview.reviewed,true);assert.deepEqual(await trips(),[]);
 }
 assert.equal(await save.isEnabled(),true);
 assert.ok(!calls.some(path=>/route-estimate|travel-agent/.test(path)),calls.join(','));
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});
