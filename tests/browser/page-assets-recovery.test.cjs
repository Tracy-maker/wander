const assert=require('node:assert/strict');
const {test}=require('node:test');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
if(!['localhost','127.0.0.1'].includes(base.hostname))throw Error('Local browser build required');
test('a failed lazy page gives a true reload rather than retrying the rejected module',async()=>{
 const browser=await chromium.launch(process.env.TEST_CHROMIUM_EXECUTABLE?{executablePath:process.env.TEST_CHROMIUM_EXECUTABLE}:{});
 try{
  const page=await browser.newPage({viewport:{width:390,height:850}});
  page.setDefaultTimeout(12000);
  let block=true;
  await page.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==base.origin)return r.abort();
   if(block&&/\/Help\.[\w-]+\.chunk\.js$/.test(u.pathname))return r.fulfill({status:404,body:'Not found'});
   if(u.pathname.startsWith('/api/'))return r.fulfill({status:503,json:{}});
   return r.continue();
  });
  await page.goto(base.origin+'/help');
  const reload=page.getByRole('button',{name:'Reload page',exact:true});
  await reload.waitFor();
  await page.evaluate(()=>localStorage.setItem('wander.qa.page-assets','saved guest data'));
  block=false;
  await reload.click();
  await page.getByRole('heading',{name:'Choose your first tool',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>localStorage.getItem('wander.qa.page-assets')),'saved guest data');
  assert.match(page.url(),/\/help$/);
 }finally{await browser.close()}
});
