const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');
test('Quick start is reachable from Home and Footer and fits a narrow phone',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:360,height:800}});
  await page.goto(base);
  await page.getByRole('link',{name:'New here? Start here',exact:true}).click();
  await page.waitForURL('**/help');
  await page.getByRole('heading',{name:'Plan your first trip.',exact:true}).waitFor();
  assert.equal(await page.locator('.ww-start-steps li').count(),3);
  assert.equal(await page.locator('.ww-guide-section').count(),7);
  assert.equal(await page.locator('.ww-guide-illustration').count(),7);
  await page.getByRole('navigation',{name:'Guide topics'}).getByRole('link',{name:'Events',exact:true}).click();
  await page.waitForURL('**/help#events');
  assert.ok(await page.locator('.ww-quick-start').evaluate(el=>el.scrollWidth<=el.clientWidth+2));
  await page.locator('.ww-start-steps').getByRole('link',{name:'Open My Trip',exact:true}).click();
  await page.waitForURL('**/trip');
  await page.getByRole('navigation',{name:'Footer navigation'}).getByRole('link',{name:'Quick start',exact:true}).click();
  await page.waitForURL('**/help');
  await page.getByRole('link',{name:'See a sample plan',exact:true}).click();
  await page.getByText(/Sample data only/).waitFor();
 }finally{await browser.close();}
});
