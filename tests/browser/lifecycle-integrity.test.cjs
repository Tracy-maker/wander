const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Use isolated local app only.');
test('corrupt history and a stale archive/reopen confirmation cannot overwrite or misreport a trip',async()=>{
 const browser=await chromium.launch({executablePath:process.env.TEST_CHROMIUM_EXECUTABLE});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const planKey='wander.pip.itineraries.v1',lifeKey='wander.trip.lifecycle.v1.integrity-fixture';
  const record={id:'integrity-fixture',name:'Integrity fixture',destination:'Osaka',source:'manual',currency:'JPY',budget:0,startDate:'2026-01-01',days:[{id:'first',day:1,items:[{id:'stop-1',title:'Museum',time:'09:00',category:'Culture',estimate:null}]}]};
  const visit={id:'stop-1',title:'Museum',date:'2026-01-01'};
  const corrupt=JSON.stringify({stage:'traveling',visits:[visit,visit]});
  await page.addInitScript(({planKey,lifeKey,record,corrupt})=>{
   if(localStorage.getItem(planKey)===null){localStorage.setItem(planKey,JSON.stringify([record]));localStorage.setItem(lifeKey,corrupt);}
  },{planKey,lifeKey,record,corrupt});
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin===new URL(base).origin&&!url.pathname.startsWith('/api/'))return route.continue();
   return route.abort();
  });
  await page.goto(base+'/trip/pip/integrity-fixture?view=memories');
  const panel=page.getByRole('region',{name:'Trip status',exact:true});
  await panel.getByText('Traveling',{exact:true}).waitFor();
  await panel.getByRole('button',{name:'End trip',exact:true}).click();
  await panel.getByRole('button',{name:'Finish & archive',exact:true}).click();
  await panel.getByRole('alert').filter({hasText:'without removing data'}).waitFor();
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),lifeKey),corrupt);
  const clean=JSON.stringify({stage:'traveling',visits:[visit]});
  // A separate tab repaired its synthetic history; receive the valid record.
  await page.evaluate(({lifeKey,clean})=>{localStorage.setItem(lifeKey,clean);window.dispatchEvent(new StorageEvent('storage',{key:lifeKey,newValue:clean}));},{lifeKey,clean});
  const confirm=panel.getByRole('button',{name:'Finish & archive',exact:true});
  if(!await confirm.isVisible())await panel.getByRole('button',{name:'End trip',exact:true}).click();
  // Race: another tab added a day, storage event not yet delivered.
  const expanded={...record,days:[...record.days,{id:'second',day:2,items:[{id:'stop-2',title:'Park',time:'10:00',category:'Nature',estimate:null}]}]};
  await page.evaluate(({planKey,expanded})=>localStorage.setItem(planKey,JSON.stringify([expanded])),{planKey,expanded});
  await confirm.click();
  await panel.getByRole('alert').filter({hasText:'This trip changed'}).waitFor();
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),lifeKey),clean);
  await page.evaluate(({planKey,expanded})=>window.dispatchEvent(new StorageEvent('storage',{key:planKey,newValue:JSON.stringify([expanded])})),{planKey,expanded});
  await panel.getByRole('button',{name:'End trip',exact:true}).click();
  await panel.getByRole('button',{name:'Finish & archive',exact:true}).click();
  await panel.getByText('Finished · Archived',{exact:true}).waitFor();
  const archived=JSON.parse(await page.evaluate(k=>localStorage.getItem(k),lifeKey));
  assert.equal(archived.report.days,2);assert.equal(archived.report.planned,2);assert.deepEqual(archived.visits,[visit]);
  await panel.getByRole('button',{name:'Reopen trip',exact:true}).click();
  const reopened=JSON.stringify({...archived,stage:'traveling',report:null,finishedOn:''});
  await page.evaluate(({lifeKey,reopened})=>localStorage.setItem(lifeKey,reopened),{lifeKey,reopened});
  await panel.getByRole('button',{name:'Confirm reopen',exact:true}).click();
  await panel.getByRole('alert').filter({hasText:'This trip changed'}).waitFor();
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),lifeKey),reopened);
 }finally{await browser.close();}
});
