const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');
test('The illustrated guide stays compact and changes with the selected tool',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:360,height:800}});
  await page.goto(base);
  await page.getByRole('link',{name:'New here? Start here',exact:true}).click();
  await page.waitForURL('**/help');
  await page.getByRole('heading',{name:'Plan your first trip.',exact:true}).waitFor();
  assert.equal(await page.locator('.ww-start-steps li').count(),3);
  assert.equal(await page.locator('.ww-guide-section').count(),1);
  assert.equal(await page.locator('.ww-guide-illustration').count(),1);
  assert.ok(await page.locator('.ww-quick-start').evaluate(el=>el.scrollWidth<=el.clientWidth+2));
  await page.getByRole('button',{name:'Try saving this example'}).click();
  await page.getByRole('status').filter({hasText:'Saved in this example'}).waitFor();
  const topics=page.getByRole('navigation',{name:'Guide topics'});
  assert.equal(await topics.getByRole('button').count(),7);
  await topics.getByRole('button',{name:'Events',exact:true}).click();
  await page.getByRole('heading',{name:'See what’s on that day',exact:true}).waitFor();
  assert.equal(await page.locator('.ww-guide-illustration').count(),1);
  await topics.getByRole('button',{name:'My Trip',exact:true}).click();
  await page.getByRole('link',{name:'Open My Trip',exact:true}).click();
  await page.waitForURL('**/trip');
  await page.getByRole('navigation',{name:'Footer navigation'}).getByRole('link',{name:'Quick start',exact:true}).click();
  await page.waitForURL('**/help');
  await topics.getByRole('button',{name:'Pip',exact:true}).click();
  await page.getByRole('link',{name:'See a sample plan',exact:true}).click();
  await page.getByText(/Sample data only/).waitFor();
 }finally{await browser.close();}
});
