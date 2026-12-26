const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const origin=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
assert.ok(['127.0.0.1','localhost'].includes(new URL(origin).hostname));
const id='jakarta-layout',draftKey='wander.pip.review-draft.v1.'+id,savedKey='wander.pip.itineraries.v1';
const empty={id,kind:'guided',persistent:true,updated:1,plan:{
 source:'manual',name:'A week in Jakarta',destination:'Jakarta, Jakarta Special Capital Region, Indonesia',departureCity:'Melbourne, Australia',
 startDate:'2031-01-22',currency:'IDR',budget:0,budgetIntent:'later',
 arrival:{date:'2031-01-22',planThatDay:false},
 days:Array.from({length:7},(_,i)=>({day:i+1,items:[]}))
}};
const jakarta={name:'Jakarta',country:'Indonesia',country_code:'ID',admin1:'Jakarta Special Capital Region',timezone:'Asia/Jakarta',latitude:-6.1754,longitude:106.8272};
for(const width of [320,390,1280])test('empty Jakarta draft keeps the arrival day open and puts save, back and discard in distinct places at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width,height:850}});p.setDefaultTimeout(9000);
 await p.addInitScript(({draftKey,empty})=>{if(!localStorage.getItem(draftKey))localStorage.setItem(draftKey,JSON.stringify(empty));},{draftKey,empty});
 await p.route('**/*',r=>new URL(r.request().url()).origin===new URL(origin).origin?r.continue():r.abort());
 await p.route('https://geocoding-api.open-meteo.com/**',r=>r.fulfill({json:{results:[jakarta]}}));
 await p.route('**/api/events?*',r=>r.fulfill({json:{events:[],holidays:[]}}));
 await p.route('**/api/discover?*',r=>{
  const food=new URL(r.request().url()).searchParams.get('type')==='restaurants';
  const places=Array.from({length:28},(_,i)=>({id:(food?'f':'s')+i,name:(food?'Jakarta restaurant ':'Jakarta museum ')+i,latitude:-6.1754+i/18000,longitude:106.8272+i/17000,source:'Synthetic test listing',kind:food?'restaurant':'museum',admission:'free'}));
  return r.fulfill({json:{places}});
 });
 await p.goto(origin+'/trip/draft/'+id);
 const actions=p.getByRole('region',{name:'Draft actions'});
 const save=actions.getByRole('button',{name:'Save dates for manual planning',exact:true}),back=actions.getByRole('link',{name:'Back to My Trip',exact:true}),discard=actions.getByRole('button',{name:'Discard draft',exact:true});
 await save.waitFor();
 assert.equal(await p.getByText('7 days without stops',{exact:true}).isVisible(),true);
 assert.equal(await p.locator('summary').filter({hasText:/Day \d+ · 0 stops/}).count(),0);
 const [s,b,d]=await Promise.all([save.boundingBox(),back.boundingBox(),discard.boundingBox()]);
 assert.ok(s.height>=44&&b.height>=44&&d.height>=44);
 assert.ok(d.y>s.y+s.height&&d.y>b.y+b.height);
 assert.equal(await p.locator('body').evaluate(e=>e.scrollWidth<=innerWidth),true);
 assert.notEqual(await save.evaluate(e=>getComputedStyle(e).backgroundColor),await back.evaluate(e=>getComputedStyle(e).backgroundColor));
 if(width<=390)assert.ok(b.y>=s.y+s.height);
 await discard.click();
 const keep=actions.getByRole('button',{name:'Keep draft',exact:true});
 assert.ok(await keep.evaluate(e=>e===document.activeElement));
 await keep.press('Escape');
 await discard.waitFor();
 await p.waitForFunction(()=>document.activeElement?.textContent==='Discard draft');
 assert.equal(await p.evaluate(k=>Boolean(localStorage.getItem(k)),draftKey),true);
 await p.getByRole('button',{name:'Draft with Pip',exact:true}).click();
 const modal=p.getByRole('dialog',{name:'Plan the open time'});
 await modal.getByRole('heading',{name:'Review your draft',exact:true}).waitFor();
 await modal.getByRole('region',{name:'Draft for Day 1',exact:true}).getByText('Arrival day kept open.',{exact:true}).waitFor();
 for(let i=2;i<=7;i++)await modal.getByRole('region',{name:'Draft for Day '+i,exact:true}).getByText(/Jakarta museum/).first().waitFor();
 await modal.getByRole('button',{name:/^Add \d+ selected to draft$/}).click();
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),savedKey),null);
 await p.getByText('1 day without stops',{exact:true}).waitFor();
 await actions.getByRole('button',{name:'Save to My Trip',exact:true}).click();
 try{await p.getByText('Trip saved',{exact:true}).waitFor({timeout:3000});}catch(error){throw new Error('Save failed at '+p.url()+': '+(await p.getByRole('alert').allTextContents()).join(' | '),{cause:error});}
 const [plan]=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),savedKey);
 assert.equal(plan.days[0].items.length,0);
 assert.ok(plan.days.slice(1).every(d=>d.items.some(i=>i.title.includes('Jakarta museum'))));
});
