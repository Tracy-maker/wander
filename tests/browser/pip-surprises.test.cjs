const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');
test('pressing Surprise me repeatedly gets different ideas in the same conversation without an AI call',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});
 let calls=0;
 await page.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.pathname==='/api/travel-agent'){calls++;return r.fulfill({status:503,json:{message:'Fixture unavailable'}});}
  return url.origin===new URL(base).origin?r.continue():r.abort();
 });
 await page.goto(base);
 await page.getByRole('button',{name:'Ask Pip',exact:true}).click();
 const chat=page.getByRole('complementary',{name:'Pip travel assistant'});
 const links=chat.getByRole('navigation',{name:'Pip shortcuts'}).getByRole('link');
 assert.deepEqual(await links.allTextContents(),['Explore','Agenda','My Trip']);
 assert.deepEqual(await links.evaluateAll(a=>a.map(x=>x.getAttribute('href'))),['/attractions','/events','/trip']);
 const surprise=chat.getByRole('button',{name:'Surprise me!',exact:true});
 await surprise.click();await chat.getByRole('link',{name:'Find a park',exact:false}).waitFor();
 await surprise.click();await chat.getByRole('link',{name:'Explore food',exact:false}).waitFor();
 await surprise.click();await chat.getByRole('link',{name:'Find an exhibition spot',exact:false}).waitFor();
 assert.equal(await chat.getByText(/oldest tree/).count(),1);
 assert.equal(await chat.getByText(/pastry detour/).count(),1);
 assert.equal(await chat.getByText(/small exhibition/).count(),1);
 assert.equal(calls,0);
});
