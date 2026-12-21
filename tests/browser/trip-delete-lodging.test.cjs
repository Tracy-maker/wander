const test=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');
const tripKey='wander.pip.itineraries.v1',stayKey='wander.trip.stays.v1.guest:fixture',otherKey='wander.trip.stays.v1.user:private-other:fixture',ledgerKey='wanderwhiz.trip.v1';
const trip={id:'fixture',name:'Guest Osaka',destination:'Osaka',startDate:'2030-01-01',currency:'JPY',budget:0,days:[{id:'day-one',items:[]}]};
const stay={schema:2,kind:'wanderwhiz-accommodation',tripId:'fixture',stays:[{id:'hotel',name:'Guest hotel',checkIn:'2030-01-01',checkOut:'2030-01-03',point:null,estimate:null}],dayChoices:{}};
const spending={currency:'JPY',expenses:[{id:'paid-fixture',name:'Paid hotel',amount:3000,currency:'JPY',day:'2030-01-01',category:'Accommodation',itineraryId:'fixture'}]};
for(const failure of [false,true])test('guest trip deletion '+(failure?'retains both records when storage rejects removal':'removes only its stay and leaves payments and other accounts'),async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:390,height:844}});
 await p.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await p.addInitScript(({tripKey,stayKey,otherKey,ledgerKey,trip,stay,spending})=>{
  if(sessionStorage.getItem('trip-delete-fixture'))return;
  sessionStorage.setItem('trip-delete-fixture','true');
  localStorage.setItem(tripKey,JSON.stringify([trip]));
  localStorage.setItem(stayKey,JSON.stringify(stay));
  localStorage.setItem(otherKey,JSON.stringify({...stay,stays:[{...stay.stays[0],name:'Private other account'}]}));
  localStorage.setItem(ledgerKey,JSON.stringify(spending));
 },{tripKey,stayKey,otherKey,ledgerKey,trip,stay,spending});
 await p.goto(base+'/trip/pip/fixture');
 await p.getByRole('navigation',{name:'My Plan bookmarks'}).getByRole('link',{name:'Settings',exact:true}).click();
 if(failure)await p.evaluate(k=>{
  const remove=Storage.prototype.removeItem;
  Storage.prototype.removeItem=function(key){if(key===k)throw new DOMException('Fixture: lodging removal refused','QuotaExceededError');return remove.call(this,key);};
 },stayKey);
 p.once('dialog',dialog=>dialog.accept());
 await p.getByRole('button',{name:'Delete plan',exact:true}).click();
 if(failure)await p.getByRole('alert').filter({hasText:'The trip and accommodation were kept'}).waitFor();
 else await p.waitForURL(url=>url.pathname==='/trip');
 const result=await p.evaluate(({tripKey,stayKey,otherKey,ledgerKey})=>({trip:JSON.parse(localStorage.getItem(tripKey)),stay:JSON.parse(localStorage.getItem(stayKey)),other:JSON.parse(localStorage.getItem(otherKey)),spending:JSON.parse(localStorage.getItem(ledgerKey))}),{tripKey,stayKey,otherKey,ledgerKey});
 assert.deepEqual(result.trip,failure?[trip]:[]);
 assert.deepEqual(result.stay,failure?stay:null);
 assert.equal(result.other.stays[0].name,'Private other account');
 assert.equal(result.spending.expenses[0].id,'paid-fixture');
 assert.equal(result.spending.expenses[0].amount,3000);
});
